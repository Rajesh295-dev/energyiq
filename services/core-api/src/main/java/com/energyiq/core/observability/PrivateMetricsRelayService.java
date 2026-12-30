package com.energyiq.core.observability;

import com.energyiq.core.observability.PrometheusExpositionFilter.FilteredPayload;
import com.energyiq.core.observability.PrometheusExpositionFilter.PostgresMetricsSnapshot;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpClient.Redirect;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.SynchronousQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.LongSupplier;
import javax.sql.DataSource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * Opt-in asynchronous collector relaying private AI Engine and PostgreSQL catalog metrics
 * over dedicated Bearer-authenticated endpoints.
 *
 * <p>Architectural &amp; reliability guarantees:
 * <ul>
 *   <li>Disabled by default ({@code PRIVATE_METRICS_RELAY_ENABLED=false}) with zero background threads.</li>
 *   <li>HTTP scrape handlers read only immutable cached snapshots (never blocking request threads).</li>
 *   <li>Zero-queue bounded executors ({@link SynchronousQueue} + {@code inFlight} guards) prevent task
 *       accumulation when an upstream HTTP read or JDBC call stalls.</li>
 *   <li>AI Engine fetch enforces a total end-to-end deadline covering connect, headers, AND body stream,
 *       closing the active {@link InputStream} out-of-band on timeout.</li>
 *   <li>PostgreSQL fetch uses a read-only transaction committed cleanly (avoiding artificial rollback
 *       counter increments), with {@code SET LOCAL statement_timeout}, {@code lock_timeout}, JDBC query
 *       timeout, and out-of-band {@link Statement#cancel()} on deadline expiry.</li>
 *   <li>Returns {@code UNAVAILABLE} when uncollected or older than {@code staleAfterMs} so Alloy records {@code up=0}.</li>
 *   <li>In cloud mode, logical {@code job="postgres-exporter"} is backed by this relay, not a standalone exporter process.</li>
 * </ul>
 */
@Service
public class PrivateMetricsRelayService {
    private static final Logger log = LoggerFactory.getLogger(PrivateMetricsRelayService.class);
    private static final long FAILURE_LOG_INTERVAL_MS = 30_000L;

    public enum RelayStatus {
        DISABLED,
        FRESH,
        UNAVAILABLE
    }

    public record RelayResult(
            RelayStatus status,
            String payload,
            Instant collectedAt
    ) {
        public static RelayResult disabled() {
            return new RelayResult(RelayStatus.DISABLED, "", null);
        }

        public static RelayResult unavailable() {
            return new RelayResult(RelayStatus.UNAVAILABLE, "", null);
        }
    }

    private record CachedSnapshot(
            String payload,
            Instant collectedAt,
            long collectedAtNanos
    ) {
    }

    private final PrivateMetricsRelayProperties properties;
    private final DataSource dataSource;
    private final URI aiMetricsUri;
    private final HttpClient httpClient;
    private final Clock clock;
    private final LongSupplier nanoTimeSupplier;

    private final AtomicReference<CachedSnapshot> aiCache = new AtomicReference<>();
    private final AtomicReference<CachedSnapshot> pgCache = new AtomicReference<>();
    private final AtomicLong lastAiWarnMs = new AtomicLong(0L);
    private final AtomicLong lastPgWarnMs = new AtomicLong(0L);
    private final AtomicBoolean aiWasFailing = new AtomicBoolean(false);
    private final AtomicBoolean pgWasFailing = new AtomicBoolean(false);

    private final AtomicBoolean aiCollectionInFlight = new AtomicBoolean(false);
    private final AtomicBoolean pgCollectionInFlight = new AtomicBoolean(false);
    private final AtomicReference<InputStream> activeAiStream = new AtomicReference<>();
    private final AtomicReference<Statement> activePgStatement = new AtomicReference<>();

    private final AtomicLong aiSkippedWhileBusy = new AtomicLong(0L);
    private final AtomicLong pgSkippedWhileBusy = new AtomicLong(0L);
    private final AtomicLong aiCollectionFailures = new AtomicLong(0L);
    private final AtomicLong pgCollectionFailures = new AtomicLong(0L);

    private ScheduledExecutorService scheduler;
    private ExecutorService aiCollectorExecutor;
    private ExecutorService dbCollectorExecutor;

    @Autowired
    public PrivateMetricsRelayService(
            PrivateMetricsRelayProperties properties,
            DataSource dataSource,
            @Value("${energyiq.ai-engine.base-url:http://127.0.0.1:8000}") String aiEngineBaseUrl
    ) {
        this(properties, dataSource, aiEngineBaseUrl, Clock.systemUTC(), System::nanoTime);
    }

    PrivateMetricsRelayService(
            PrivateMetricsRelayProperties properties,
            DataSource dataSource,
            String aiEngineBaseUrl,
            Clock clock,
            LongSupplier nanoTimeSupplier
    ) {
        this.properties = properties;
        this.dataSource = dataSource;
        this.aiMetricsUri = buildAiMetricsUri(aiEngineBaseUrl);
        this.clock = clock;
        this.nanoTimeSupplier = nanoTimeSupplier;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofMillis(properties.getAiConnectTimeoutMs()))
                .followRedirects(Redirect.NEVER)
                .build();
    }

    private static URI buildAiMetricsUri(String baseUrl) {
        if (baseUrl == null || baseUrl.isBlank()) {
            return null;
        }
        String trimmed = baseUrl.trim();
        while (trimmed.endsWith("/")) {
            trimmed = trimmed.substring(0, trimmed.length() - 1);
        }
        try {
            URI uri = URI.create(trimmed + "/metrics");
            String scheme = uri.getScheme();
            if ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme)) {
                return uri;
            }
            return null;
        } catch (IllegalArgumentException ex) {
            return null;
        }
    }

    private static ExecutorService newZeroQueueExecutor(String threadName) {
        return new ThreadPoolExecutor(
                1,
                1,
                0L,
                TimeUnit.MILLISECONDS,
                new SynchronousQueue<>(),
                r -> {
                    Thread t = new Thread(r, threadName);
                    t.setDaemon(true);
                    return t;
                },
                new ThreadPoolExecutor.AbortPolicy()
        );
    }

    @PostConstruct
    void start() {
        if (!properties.isEnabled()) {
            return;
        }
        ensureExecutors();
        this.scheduler = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread t = new Thread(r, "energyiq-private-metrics-relay");
            t.setDaemon(true);
            return t;
        });
        long intervalMs = properties.getPollIntervalMs();
        this.scheduler.scheduleWithFixedDelay(this::runCollectionCycleSafely, 0L, intervalMs, TimeUnit.MILLISECONDS);
        log.info(
                "Private metrics relay enabled pollIntervalMs={} staleAfterMs={} aiTotalTimeoutMs={} aiMaxBytes={} dbStmtTimeoutMs={} dbAcquireTimeoutMs={}",
                intervalMs,
                properties.getStaleAfterMs(),
                properties.getAiTotalTimeoutMs(),
                properties.getAiMaxResponseBytes(),
                properties.getDbStatementTimeoutMs(),
                properties.getDbAcquireTimeoutMs()
        );
    }

    private synchronized void ensureExecutors() {
        if (this.aiCollectorExecutor == null || this.aiCollectorExecutor.isShutdown()) {
            this.aiCollectorExecutor = newZeroQueueExecutor("energyiq-ai-metrics-collect");
        }
        if (this.dbCollectorExecutor == null || this.dbCollectorExecutor.isShutdown()) {
            this.dbCollectorExecutor = newZeroQueueExecutor("energyiq-pg-metrics-collect");
        }
    }

    @PreDestroy
    void stop() {
        if (scheduler != null) {
            scheduler.shutdownNow();
        }
        closeActiveAiStream();
        cancelActivePgStatement();
        if (aiCollectorExecutor != null) {
            aiCollectorExecutor.shutdownNow();
        }
        if (dbCollectorExecutor != null) {
            dbCollectorExecutor.shutdownNow();
        }
    }

    public boolean isEnabled() {
        return properties.isEnabled();
    }

    public RelayResult getAiEngineMetrics() {
        return resolveResult(aiCache.get());
    }

    public RelayResult getPostgresMetrics() {
        return resolveResult(pgCache.get());
    }

    long getAiSkippedWhileBusy() {
        return aiSkippedWhileBusy.get();
    }

    long getPgSkippedWhileBusy() {
        return pgSkippedWhileBusy.get();
    }

    long getAiCollectionFailures() {
        return aiCollectionFailures.get();
    }

    long getPgCollectionFailures() {
        return pgCollectionFailures.get();
    }

    private RelayResult resolveResult(CachedSnapshot snapshot) {
        if (!properties.isEnabled()) {
            return RelayResult.disabled();
        }
        if (snapshot == null) {
            return RelayResult.unavailable();
        }
        long ageMs = Math.max(0L, TimeUnit.NANOSECONDS.toMillis(nanoTimeSupplier.getAsLong() - snapshot.collectedAtNanos()));
        if (ageMs > properties.getStaleAfterMs()) {
            return RelayResult.unavailable();
        }
        return new RelayResult(RelayStatus.FRESH, snapshot.payload(), snapshot.collectedAt());
    }

    void runCollectionCycleSafely() {
        if (!properties.isEnabled()) {
            return;
        }
        try {
            collectAiEngineMetricsBounded();
        } catch (Throwable ex) {
            aiCollectionFailures.incrementAndGet();
            recordFailure("ai-engine", ex, aiWasFailing, lastAiWarnMs);
        }
        try {
            collectPostgresMetricsBounded();
        } catch (Throwable ex) {
            pgCollectionFailures.incrementAndGet();
            recordFailure("postgres", ex, pgWasFailing, lastPgWarnMs);
        }
    }

    void collectAiEngineMetricsBounded() {
        if (!properties.isEnabled()) {
            return;
        }
        if (!aiCollectionInFlight.compareAndSet(false, true)) {
            aiSkippedWhileBusy.incrementAndGet();
            return;
        }
        ensureExecutors();
        Future<?> future;
        try {
            future = aiCollectorExecutor.submit(() -> {
                try {
                    collectAiEngineMetrics();
                } finally {
                    aiCollectionInFlight.set(false);
                }
            });
        } catch (RejectedExecutionException ex) {
            aiCollectionInFlight.set(false);
            aiSkippedWhileBusy.incrementAndGet();
            return;
        }
        try {
            future.get(properties.getAiTotalTimeoutMs(), TimeUnit.MILLISECONDS);
        } catch (TimeoutException ex) {
            closeActiveAiStream();
            future.cancel(true);
            throw new IllegalStateException("AI Engine metrics total deadline exceeded", ex);
        } catch (InterruptedException ex) {
            closeActiveAiStream();
            future.cancel(true);
            Thread.currentThread().interrupt();
            throw new IllegalStateException("AI Engine metrics collection interrupted", ex);
        } catch (ExecutionException ex) {
            Throwable cause = ex.getCause() != null ? ex.getCause() : ex;
            throw new IllegalStateException("AI Engine metrics collection failed", cause);
        }
    }

    void collectAiEngineMetrics() {
        if (!properties.isEnabled()) {
            return;
        }
        if (aiMetricsUri == null) {
            throw new IllegalStateException("AI Engine metrics URI not configured");
        }
        HttpRequest req = HttpRequest.newBuilder(aiMetricsUri)
                .GET()
                .timeout(Duration.ofMillis(properties.getAiReadTimeoutMs()))
                .header("Accept", "text/plain; version=0.0.4")
                .build();

        HttpResponse<InputStream> resp;
        try {
            resp = httpClient.send(req, HttpResponse.BodyHandlers.ofInputStream());
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("AI metrics fetch interrupted", ex);
        } catch (IOException ex) {
            throw new IllegalStateException("AI metrics fetch failed", ex);
        }

        String raw;
        try (InputStream in = resp.body()) {
            activeAiStream.set(in);
            if (resp.statusCode() != 200) {
                throw new IllegalStateException("Unexpected HTTP status " + resp.statusCode());
            }
            raw = readBoundedUtf8(in, properties.getAiMaxResponseBytes());
        } catch (IOException ex) {
            throw new IllegalStateException("AI metrics stream read failed", ex);
        } finally {
            activeAiStream.set(null);
        }

        Instant collectedAt = clock.instant();
        FilteredPayload filtered = PrometheusExpositionFilter.filterAiEnginePayload(raw, collectedAt);
        if (filtered.sampleCount() == 0) {
            throw new IllegalStateException("No allowlisted metrics in AI Engine response");
        }
        aiCache.set(new CachedSnapshot(filtered.expositionText(), collectedAt, nanoTimeSupplier.getAsLong()));
        recordRecovery("ai-engine", aiWasFailing);
    }

    void collectPostgresMetricsBounded() {
        if (!properties.isEnabled()) {
            return;
        }
        if (!pgCollectionInFlight.compareAndSet(false, true)) {
            pgSkippedWhileBusy.incrementAndGet();
            return;
        }
        ensureExecutors();
        Future<?> future;
        try {
            future = dbCollectorExecutor.submit(() -> {
                try {
                    collectPostgresMetrics();
                } finally {
                    pgCollectionInFlight.set(false);
                }
            });
        } catch (RejectedExecutionException ex) {
            pgCollectionInFlight.set(false);
            pgSkippedWhileBusy.incrementAndGet();
            return;
        }
        try {
            future.get(properties.getDbAcquireTimeoutMs() + properties.getDbStatementTimeoutMs(), TimeUnit.MILLISECONDS);
        } catch (TimeoutException ex) {
            cancelActivePgStatement();
            future.cancel(true);
            throw new IllegalStateException("PostgreSQL metrics collection timed out", ex);
        } catch (InterruptedException ex) {
            cancelActivePgStatement();
            future.cancel(true);
            Thread.currentThread().interrupt();
            throw new IllegalStateException("PostgreSQL metrics collection interrupted", ex);
        } catch (ExecutionException ex) {
            Throwable cause = ex.getCause() != null ? ex.getCause() : ex;
            throw new IllegalStateException("PostgreSQL metrics collection failed", cause);
        }
    }

    void collectPostgresMetrics() {
        if (!properties.isEnabled()) {
            return;
        }
        int stmtTimeoutMs = properties.getDbStatementTimeoutMs();
        int queryTimeoutSec = Math.max(1, (int) Math.ceil(stmtTimeoutMs / 1000.0));
        PostgresMetricsSnapshot snap;

        try (Connection conn = dataSource.getConnection()) {
            boolean originalAutoCommit = conn.getAutoCommit();
            boolean originalReadOnly = conn.isReadOnly();
            try {
                conn.setReadOnly(true);
                conn.setAutoCommit(false);

                String productName = conn.getMetaData().getDatabaseProductName();
                boolean isPostgres = productName != null && productName.toLowerCase().contains("postgresql");
                if (!isPostgres) {
                    throw new IllegalStateException("Non-PostgreSQL datasource skipped");
                }
                try (Statement st = conn.createStatement()) {
                    activePgStatement.set(st);
                    st.setQueryTimeout(queryTimeoutSec);
                    st.execute("SET LOCAL statement_timeout = '" + stmtTimeoutMs + "ms'");
                    st.execute("SET LOCAL lock_timeout = '1000ms'");
                } finally {
                    activePgStatement.set(null);
                }
                snap = queryPostgresCatalog(conn, queryTimeoutSec);
                // Commit read-only transaction so SET LOCAL releases cleanly without inflating
                // pg_stat_database_xact_rollback with artificial collector rollbacks.
                conn.commit();
            } catch (SQLException ex) {
                try {
                    conn.rollback();
                } catch (SQLException ignored) {
                    // ignore rollback failure on broken connection
                }
                throw ex;
            } finally {
                activePgStatement.set(null);
                try {
                    conn.setAutoCommit(originalAutoCommit);
                } catch (SQLException ignored) {
                    // connection closing
                }
                try {
                    conn.setReadOnly(originalReadOnly);
                } catch (SQLException ignored) {
                    // connection closing
                }
            }
        } catch (SQLException ex) {
            throw new IllegalStateException("PostgreSQL catalog query failed", ex);
        }

        Instant collectedAt = clock.instant();
        String exposition = PrometheusExpositionFilter.formatPostgresMetrics(snap, collectedAt);
        pgCache.set(new CachedSnapshot(exposition, collectedAt, nanoTimeSupplier.getAsLong()));
        recordRecovery("postgres", pgWasFailing);
    }

    private PostgresMetricsSnapshot queryPostgresCatalog(Connection conn, int queryTimeoutSec) throws SQLException {
        String dbName;
        long xactCommit;
        long xactRollback;
        long tupFetched;
        long tupInserted;
        long tupUpdated;
        long tupDeleted;
        long blksHit;
        long blksRead;

        try (PreparedStatement ps = conn.prepareStatement("""
                SELECT datname, xact_commit, xact_rollback, tup_fetched, tup_inserted,
                       tup_updated, tup_deleted, blks_hit, blks_read
                  FROM pg_stat_database
                 WHERE datname = current_database()
                """)) {
            activePgStatement.set(ps);
            ps.setQueryTimeout(queryTimeoutSec);
            try (ResultSet rs = ps.executeQuery()) {
                if (!rs.next()) {
                    throw new SQLException("pg_stat_database returned no row for current_database()");
                }
                dbName = rs.getString("datname");
                xactCommit = rs.getLong("xact_commit");
                xactRollback = rs.getLong("xact_rollback");
                tupFetched = rs.getLong("tup_fetched");
                tupInserted = rs.getLong("tup_inserted");
                tupUpdated = rs.getLong("tup_updated");
                tupDeleted = rs.getLong("tup_deleted");
                blksHit = rs.getLong("blks_hit");
                blksRead = rs.getLong("blks_read");
            }
        } finally {
            activePgStatement.set(null);
        }

        Map<String, Long> states = new LinkedHashMap<>();
        try (PreparedStatement ps = conn.prepareStatement("""
                SELECT COALESCE(NULLIF(state, ''), 'unknown') AS state, COUNT(*)::bigint AS cnt
                  FROM pg_stat_activity
                 WHERE datname = current_database()
                 GROUP BY COALESCE(NULLIF(state, ''), 'unknown')
                """)) {
            activePgStatement.set(ps);
            ps.setQueryTimeout(queryTimeoutSec);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    states.put(rs.getString("state"), rs.getLong("cnt"));
                }
            }
        } finally {
            activePgStatement.set(null);
        }

        long maxConnections;
        try (PreparedStatement ps = conn.prepareStatement("SELECT current_setting('max_connections')::bigint")) {
            activePgStatement.set(ps);
            ps.setQueryTimeout(queryTimeoutSec);
            try (ResultSet rs = ps.executeQuery()) {
                if (!rs.next()) {
                    throw new SQLException("max_connections setting unavailable");
                }
                maxConnections = rs.getLong(1);
            }
        } finally {
            activePgStatement.set(null);
        }

        long dbSizeBytes;
        try (PreparedStatement ps = conn.prepareStatement("SELECT pg_database_size(current_database())::bigint")) {
            activePgStatement.set(ps);
            ps.setQueryTimeout(queryTimeoutSec);
            try (ResultSet rs = ps.executeQuery()) {
                if (!rs.next()) {
                    throw new SQLException("pg_database_size unavailable");
                }
                dbSizeBytes = rs.getLong(1);
            }
        } finally {
            activePgStatement.set(null);
        }

        return new PostgresMetricsSnapshot(
                dbName,
                xactCommit,
                xactRollback,
                tupFetched,
                tupInserted,
                tupUpdated,
                tupDeleted,
                blksHit,
                blksRead,
                dbSizeBytes,
                maxConnections,
                states
        );
    }

    private void closeActiveAiStream() {
        InputStream in = activeAiStream.getAndSet(null);
        if (in != null) {
            try {
                in.close();
            } catch (IOException ignored) {
                // closing stalled stream out-of-band
            }
        }
    }

    private void cancelActivePgStatement() {
        Statement st = activePgStatement.get();
        if (st != null) {
            try {
                st.cancel();
            } catch (SQLException ignored) {
                // driver may already be closing
            }
        }
    }

    static String readBoundedUtf8(InputStream in, int maxBytes) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream(Math.min(maxBytes, 8192));
        byte[] buf = new byte[4096];
        int total = 0;
        int read;
        while ((read = in.read(buf)) != -1) {
            total += read;
            if (total > maxBytes) {
                throw new IOException("Upstream metrics response exceeded limit of " + maxBytes + " bytes");
            }
            out.write(buf, 0, read);
        }
        return out.toString(StandardCharsets.UTF_8);
    }

    private void recordFailure(String source, Throwable ex, AtomicBoolean wasFailing, AtomicLong lastWarnMs) {
        wasFailing.set(true);
        long now = clock.millis();
        long prev = lastWarnMs.get();
        if (prev == 0L || (now - prev) >= FAILURE_LOG_INTERVAL_MS) {
            if (lastWarnMs.compareAndSet(prev, now)) {
                String causeType = ex.getCause() != null ? ex.getCause().getClass().getSimpleName() : "none";
                log.warn(
                        "Private metrics collection failed source={} type={} cause={}",
                        source,
                        ex.getClass().getSimpleName(),
                        causeType
                );
            }
        }
    }

    private void recordRecovery(String source, AtomicBoolean wasFailing) {
        if (wasFailing.compareAndSet(true, false)) {
            log.info("Private metrics collection recovered source={}", source);
        }
    }
}
