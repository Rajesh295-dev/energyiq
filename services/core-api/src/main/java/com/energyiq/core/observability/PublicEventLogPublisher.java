package com.energyiq.core.observability;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

/**
 * Publishes an isolated, allowlisted, sanitized domain event stream to Grafana Loki OSS or
 * Grafana Cloud Loki (`stream="public_events"`) when `LOKI_PUSH_URL` is configured. Supports
 * optional HTTP Basic authentication via `LOKI_USERNAME` and `LOKI_WRITE_TOKEN` (fails safely when
 * partially configured). Never forwards raw container logs, session IDs, IP addresses, credentials,
 * connection strings, or stack traces.
 */
@Component
public class PublicEventLogPublisher {

    private static final Logger log = LoggerFactory.getLogger(PublicEventLogPublisher.class);

    public enum Channel {
        CAMPUS_ENERGY("campus-energy"),
        EV_OPERATIONS("ev-operations"),
        SYSTEM_HEALTH("system-health");

        private final String label;

        Channel(String label) {
            this.label = label;
        }

        public String label() {
            return label;
        }
    }

    public enum Level {
        INFO("info"),
        WARN("warn"),
        ERROR("error");

        private final String label;

        Level(String label) {
            this.label = label;
        }

        public String label() {
            return label;
        }
    }

    private record QueuedEvent(Channel channel, Level level, String timestampNs, String message) {}

    private static final int MAX_QUEUE_SIZE = 256;
    private static final int MAX_BATCH_SIZE = 32;
    private static final int MAX_MESSAGE_CHARS = 240;
    static final int DEFAULT_CONNECT_TIMEOUT_MS = 2000;
    static final int DEFAULT_READ_TIMEOUT_MS = 5000;
    private static final int MIN_CONNECT_TIMEOUT_MS = 200;
    private static final int MIN_READ_TIMEOUT_MS = 500;
    private static final long DEFAULT_FAILURE_LOG_INTERVAL_MS = 30_000L;

    private static final Pattern CONTROL_CHARS = Pattern.compile("[\\r\\n\\t\\p{Cntrl}]+");
    private static final Pattern SESSION_ID_PATTERN = Pattern.compile("\\bs-[a-zA-Z0-9_-]{8,}\\b");
    private static final Pattern IPV4_PATTERN = Pattern.compile("\\b\\d{1,3}(?:\\.\\d{1,3}){3}\\b");
    private static final Pattern SENSITIVE_KV_PATTERN =
            Pattern.compile("(?i)\\b(password|secret|token|authorization|dsn|jdbc:|postgresql://)[^\\s,;]*");

    private final ArrayBlockingQueue<QueuedEvent> queue = new ArrayBlockingQueue<>(MAX_QUEUE_SIZE);
    private final ObjectMapper objectMapper;
    private final RestClient restClient;
    private final URI pushUri;
    private final boolean enabled;
    private final boolean basicAuthEnabled;
    private final boolean configurationError;
    private final int connectTimeoutMs;
    private final int readTimeoutMs;
    private final long failureLogIntervalMs;
    private final AtomicInteger consecutiveFlushFailures = new AtomicInteger(0);
    private final AtomicLong totalFailedFlushes = new AtomicLong(0);
    private final AtomicLong successfulFlushes = new AtomicLong(0);
    private final AtomicLong deliveredEvents = new AtomicLong(0);
    private final AtomicLong droppedEvents = new AtomicLong(0);
    private final AtomicLong lastFailureLogAtMs = new AtomicLong(0);
    private final AtomicInteger suppressedFailureLogs = new AtomicInteger(0);
    private final AtomicReference<Instant> lastFlushSuccessAt = new AtomicReference<>(null);
    private final AtomicReference<String> lastFailureReason = new AtomicReference<>(null);
    private ScheduledExecutorService flusher;

    @Autowired
    public PublicEventLogPublisher(
            ObjectMapper objectMapper,
            RestClient.Builder builder,
            @Value("${energyiq.observability.loki-push-url:}") String lokiPushUrl,
            @Value("${energyiq.observability.loki-username:}") String lokiUsername,
            @Value("${energyiq.observability.loki-write-token:}") String lokiWriteToken,
            @Value("${energyiq.observability.loki-connect-timeout-ms:2000}") int connectTimeoutMs,
            @Value("${energyiq.observability.loki-read-timeout-ms:5000}") int readTimeoutMs
    ) {
        this(
                objectMapper,
                builder,
                lokiPushUrl,
                lokiUsername,
                lokiWriteToken,
                true,
                connectTimeoutMs,
                readTimeoutMs,
                DEFAULT_FAILURE_LOG_INTERVAL_MS
        );
    }

    PublicEventLogPublisher(
            ObjectMapper objectMapper,
            RestClient.Builder builder,
            String lokiPushUrl
    ) {
        this(
                objectMapper,
                builder,
                lokiPushUrl,
                "",
                "",
                true,
                DEFAULT_CONNECT_TIMEOUT_MS,
                DEFAULT_READ_TIMEOUT_MS,
                DEFAULT_FAILURE_LOG_INTERVAL_MS
        );
    }

    PublicEventLogPublisher(
            ObjectMapper objectMapper,
            RestClient.Builder builder,
            String lokiPushUrl,
            boolean configureTimeouts
    ) {
        this(
                objectMapper,
                builder,
                lokiPushUrl,
                "",
                "",
                configureTimeouts,
                DEFAULT_CONNECT_TIMEOUT_MS,
                DEFAULT_READ_TIMEOUT_MS,
                DEFAULT_FAILURE_LOG_INTERVAL_MS
        );
    }

    PublicEventLogPublisher(
            ObjectMapper objectMapper,
            RestClient.Builder builder,
            String lokiPushUrl,
            String lokiUsername,
            String lokiWriteToken,
            boolean configureTimeouts
    ) {
        this(
                objectMapper,
                builder,
                lokiPushUrl,
                lokiUsername,
                lokiWriteToken,
                configureTimeouts,
                DEFAULT_CONNECT_TIMEOUT_MS,
                DEFAULT_READ_TIMEOUT_MS,
                DEFAULT_FAILURE_LOG_INTERVAL_MS
        );
    }

    PublicEventLogPublisher(
            ObjectMapper objectMapper,
            RestClient.Builder builder,
            String lokiPushUrl,
            String lokiUsername,
            String lokiWriteToken,
            boolean configureTimeouts,
            int connectTimeoutMs,
            int readTimeoutMs,
            long failureLogIntervalMs
    ) {
        this.objectMapper = objectMapper;
        this.connectTimeoutMs = Math.max(MIN_CONNECT_TIMEOUT_MS, connectTimeoutMs);
        this.readTimeoutMs = Math.max(MIN_READ_TIMEOUT_MS, readTimeoutMs);
        this.failureLogIntervalMs = Math.max(0L, failureLogIntervalMs);

        String trimmedUrl = lokiPushUrl == null ? "" : lokiPushUrl.trim();
        String trimmedUser = lokiUsername == null ? "" : lokiUsername.trim();
        String trimmedToken = lokiWriteToken == null ? "" : lokiWriteToken.trim();

        boolean hasUser = !trimmedUser.isEmpty();
        boolean hasToken = !trimmedToken.isEmpty();
        boolean partialAuth = hasUser != hasToken;

        if (trimmedUrl.isEmpty()) {
            this.enabled = false;
            this.basicAuthEnabled = false;
            this.configurationError = false;
            this.pushUri = null;
            this.restClient = null;
        } else if (partialAuth) {
            this.enabled = false;
            this.basicAuthEnabled = false;
            this.configurationError = true;
            this.pushUri = null;
            this.restClient = null;
            String missingVar = hasUser ? "LOKI_WRITE_TOKEN" : "LOKI_USERNAME";
            log.warn("Loki publisher disabled safely: partial cloud credentials detected ({} is missing).", missingVar);
        } else {
            URI parsed = parsePushUri(trimmedUrl);
            if (parsed == null) {
                this.enabled = false;
                this.basicAuthEnabled = false;
                this.configurationError = true;
                this.pushUri = null;
                this.restClient = null;
                log.warn("Loki publisher disabled safely: LOKI_PUSH_URL is not a valid absolute HTTP(S) URI.");
            } else {
                this.enabled = true;
                this.basicAuthEnabled = hasUser;
                this.configurationError = false;
                this.pushUri = parsed;
                RestClient.Builder configured = builder;
                if (this.basicAuthEnabled) {
                    String credentials = trimmedUser + ":" + trimmedToken;
                    String encoded = Base64.getEncoder().encodeToString(credentials.getBytes(StandardCharsets.UTF_8));
                    configured = configured.defaultHeader(HttpHeaders.AUTHORIZATION, "Basic " + encoded);
                }
                if (configureTimeouts) {
                    SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
                    factory.setConnectTimeout(Duration.ofMillis(this.connectTimeoutMs));
                    factory.setReadTimeout(Duration.ofMillis(this.readTimeoutMs));
                    configured = configured.requestFactory(factory);
                }
                this.restClient = configured.build();
            }
        }
    }

    private static URI parsePushUri(String rawUrl) {
        try {
            URI uri = URI.create(rawUrl);
            String scheme = uri.getScheme();
            if (!uri.isAbsolute() || uri.getHost() == null || scheme == null) {
                return null;
            }
            if (!"http".equalsIgnoreCase(scheme) && !"https".equalsIgnoreCase(scheme)) {
                return null;
            }
            return uri;
        } catch (IllegalArgumentException ex) {
            return null;
        }
    }

    @PostConstruct
    void start() {
        if (!enabled) {
            if (!configurationError) {
                log.info("Loki publisher disabled (LOKI_PUSH_URL not configured).");
            }
            return;
        }
        log.info(
                "Loki publisher enabled (basicAuth={}, connectTimeoutMs={}, readTimeoutMs={}).",
                basicAuthEnabled,
                connectTimeoutMs,
                readTimeoutMs
        );
        this.flusher = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread t = new Thread(r, "energyiq-loki-publisher");
            t.setDaemon(true);
            return t;
        });
        this.flusher.scheduleWithFixedDelay(this::runFlushSafely, 2, 2, TimeUnit.SECONDS);
        publish(Channel.SYSTEM_HEALTH, Level.INFO, "Core API initialized; sanitized public event stream active.");
    }

    @PreDestroy
    void stop() {
        if (flusher != null) {
            flusher.shutdownNow();
        }
    }

    void runFlushSafely() {
        try {
            flushBatch();
        } catch (Throwable t) {
            recordFailure(classifyFailure(t));
        }
    }

    public boolean isEnabled() {
        return enabled;
    }

    public boolean isBasicAuthEnabled() {
        return basicAuthEnabled;
    }

    public boolean hasConfigurationError() {
        return configurationError;
    }

    public int getConnectTimeoutMs() {
        return connectTimeoutMs;
    }

    public int getReadTimeoutMs() {
        return readTimeoutMs;
    }

    public int getConsecutiveFlushFailures() {
        return consecutiveFlushFailures.get();
    }

    public long getTotalFailedFlushes() {
        return totalFailedFlushes.get();
    }

    public long getSuccessfulFlushes() {
        return successfulFlushes.get();
    }

    public long getDeliveredEvents() {
        return deliveredEvents.get();
    }

    public long getDroppedEvents() {
        return droppedEvents.get();
    }

    public String getLastFailureReason() {
        return lastFailureReason.get();
    }

    public Instant getLastFlushSuccessAt() {
        return lastFlushSuccessAt.get();
    }

    public void publish(Channel channel, Level level, String rawMessage) {
        if (!enabled || channel == null || level == null || rawMessage == null || rawMessage.isBlank()) {
            return;
        }
        String sanitized = sanitizeMessage(rawMessage);
        if (sanitized.isEmpty()) {
            return;
        }
        Instant now = Instant.now();
        String tsNs = String.valueOf(now.getEpochSecond() * 1_000_000_000L + now.getNano());
        if (!queue.offer(new QueuedEvent(channel, level, tsNs, sanitized))) {
            queue.poll();
            droppedEvents.incrementAndGet();
            if (!queue.offer(new QueuedEvent(channel, level, tsNs, sanitized))) {
                droppedEvents.incrementAndGet();
            }
        }
    }

    public static String sanitizeMessage(String raw) {
        if (raw == null) {
            return "";
        }
        String cleaned = CONTROL_CHARS.matcher(raw).replaceAll(" ").trim();
        cleaned = SENSITIVE_KV_PATTERN.matcher(cleaned).replaceAll("[REDACTED]");
        cleaned = SESSION_ID_PATTERN.matcher(cleaned).replaceAll("[session]");
        cleaned = IPV4_PATTERN.matcher(cleaned).replaceAll("[ip]");
        if (cleaned.length() > MAX_MESSAGE_CHARS) {
            cleaned = cleaned.substring(0, MAX_MESSAGE_CHARS);
        }
        return cleaned;
    }

    static String classifyFailure(Throwable throwable) {
        if (throwable instanceof RestClientResponseException responseException) {
            return "httpStatus=" + responseException.getStatusCode().value();
        }
        String type = throwable.getClass().getSimpleName();
        Throwable cause = throwable.getCause();
        if (cause != null && cause != throwable) {
            return "exception=" + type + "(" + cause.getClass().getSimpleName() + ")";
        }
        return "exception=" + type;
    }

    private void recordFailure(String reason) {
        int consecutive = consecutiveFlushFailures.incrementAndGet();
        long totalFailures = totalFailedFlushes.incrementAndGet();
        lastFailureReason.set(reason);

        long nowMs = System.currentTimeMillis();
        long prevLogMs = lastFailureLogAtMs.get();
        boolean shouldLog = prevLogMs == 0L || (nowMs - prevLogMs) >= failureLogIntervalMs;
        if (shouldLog && lastFailureLogAtMs.compareAndSet(prevLogMs, nowMs)) {
            int suppressed = suppressedFailureLogs.getAndSet(0);
            log.warn(
                    "Loki flush failed ({}): consecutiveFailures={}, totalFailures={}, suppressedSinceLastLog={}, successfulFlushes={}, deliveredEvents={}, droppedEvents={}.",
                    reason,
                    consecutive,
                    totalFailures,
                    suppressed,
                    successfulFlushes.get(),
                    deliveredEvents.get(),
                    droppedEvents.get()
            );
        } else {
            suppressedFailureLogs.incrementAndGet();
        }
    }

    void flushBatch() {
        if (!enabled || restClient == null || pushUri == null || queue.isEmpty()) {
            return;
        }
        List<QueuedEvent> batch = new ArrayList<>(MAX_BATCH_SIZE);
        queue.drainTo(batch, MAX_BATCH_SIZE);
        if (batch.isEmpty()) {
            return;
        }

        try {
            Map<String, List<List<String>>> grouped = new LinkedHashMap<>();
            for (QueuedEvent ev : batch) {
                String key = ev.channel().label() + "|" + ev.level().label();
                grouped.computeIfAbsent(key, k -> new ArrayList<>())
                        .add(List.of(ev.timestampNs(), ev.message()));
            }

            List<Map<String, Object>> streams = new ArrayList<>(grouped.size());
            for (Map.Entry<String, List<List<String>>> entry : grouped.entrySet()) {
                String[] parts = entry.getKey().split("\\|", 2);
                streams.add(Map.of(
                        "stream", Map.of(
                                "stream", "public_events",
                                "channel", parts[0],
                                "level", parts[1],
                                "provenance", "SIMULATED"
                        ),
                        "values", entry.getValue()
                ));
            }

            String json = objectMapper.writeValueAsString(Map.of("streams", streams));
            restClient.post()
                    .uri(pushUri)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(json)
                    .retrieve()
                    .toBodilessEntity();

            long okFlushes = successfulFlushes.incrementAndGet();
            long totalDelivered = deliveredEvents.addAndGet(batch.size());
            int priorFailures = consecutiveFlushFailures.getAndSet(0);
            int suppressed = suppressedFailureLogs.getAndSet(0);
            lastFailureLogAtMs.set(0L);
            lastFlushSuccessAt.set(Instant.now());
            if (priorFailures > 0) {
                log.info(
                        "Loki flush recovered after {} failed attempt(s) (suppressedLogs={}): successfulFlushes={}, deliveredEvents={}, droppedEvents={}.",
                        priorFailures,
                        suppressed,
                        okFlushes,
                        totalDelivered,
                        droppedEvents.get()
                );
                publish(
                        Channel.SYSTEM_HEALTH,
                        Level.WARN,
                        "Loki event stream recovered after " + priorFailures + " failed flush attempt(s)."
                );
            }
        } catch (Exception ex) {
            recordFailure(classifyFailure(ex));
            // Non-blocking: Loki unavailability must never disrupt simulation or API availability.
        }
    }
}
