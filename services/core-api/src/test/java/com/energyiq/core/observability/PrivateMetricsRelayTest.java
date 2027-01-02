package com.energyiq.core.observability;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.energyiq.core.observability.PrivateMetricsRelayService.RelayResult;
import com.energyiq.core.observability.PrivateMetricsRelayService.RelayStatus;
import com.energyiq.core.observability.PrometheusExpositionFilter.FilteredPayload;
import com.energyiq.core.observability.PrometheusExpositionFilter.PostgresMetricsSnapshot;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;
import javax.sql.DataSource;
import org.junit.jupiter.api.Test;

class PrivateMetricsRelayTest {

    @Test
    void filtersAiEngineMetricsStrictlyPreservingCountersHistogramsAndSourceTimestamp() {
        String raw = """
                # HELP python_gc_objects_collected_total Objects collected
                # TYPE python_gc_objects_collected_total counter
                python_gc_objects_collected_total{generation="0"} 42
                # HELP process_cpu_seconds_total Total user and system CPU time spent in seconds.
                # TYPE process_cpu_seconds_total counter
                process_cpu_seconds_total 12.75
                # HELP process_resident_memory_bytes Resident memory size in bytes.
                # TYPE process_resident_memory_bytes gauge
                process_resident_memory_bytes 198393856.0
                # HELP energyiq_ai_http_requests_total Total HTTP requests handled by ai-engine
                # TYPE energyiq_ai_http_requests_total counter
                energyiq_ai_http_requests_total{method="POST",path="/api/v1/optimize",status="200"} 17.0
                energyiq_ai_http_requests_total{method="POST",path="/api/v1/optimize",status="200",leaked_user="alice"} 99.0
                # HELP energyiq_ai_http_request_duration_seconds HTTP request duration in seconds
                # TYPE energyiq_ai_http_request_duration_seconds histogram
                energyiq_ai_http_request_duration_seconds_bucket{le="0.5",method="POST",path="/api/v1/optimize"} 15.0
                energyiq_ai_http_request_duration_seconds_bucket{le="+Inf",method="POST",path="/api/v1/optimize"} 17.0
                energyiq_ai_http_request_duration_seconds_sum{method="POST",path="/api/v1/optimize"} 3.25
                energyiq_ai_http_request_duration_seconds_count{method="POST",path="/api/v1/optimize"} 17.0
                process_cpu_seconds_total{extra="bad"} 999.0
                energyiq_ai_ready NaN
                secret_token_metric 12345
                """;

        Instant collectedAt = Instant.parse("2026-12-30T16:50:12.345Z");
        FilteredPayload filtered = PrometheusExpositionFilter.filterAiEnginePayload(raw, collectedAt);
        String text = filtered.expositionText();

        assertThat(filtered.sampleCount()).isEqualTo(7);
        assertThat(text).contains("process_cpu_seconds_total 12.75");
        assertThat(text).contains("process_resident_memory_bytes 198393856.0");
        assertThat(text).contains("energyiq_ai_http_requests_total{method=\"POST\",path=\"/api/v1/optimize\",status=\"200\"} 17.0");
        assertThat(text).contains("energyiq_ai_http_request_duration_seconds_bucket{le=\"+Inf\",method=\"POST\",path=\"/api/v1/optimize\"} 17.0");
        assertThat(text).contains("energyiq_ai_http_request_duration_seconds_sum{method=\"POST\",path=\"/api/v1/optimize\"} 3.25");
        assertThat(text).contains("energyiq_ai_http_request_duration_seconds_count{method=\"POST\",path=\"/api/v1/optimize\"} 17.0");
        assertThat(text).contains("energyiq_relay_source_collection_timestamp_seconds{source=\"ai-engine\"} " + collectedAt.getEpochSecond() + ".345");

        // Disallowed families, disallowed labels, NaN, and scraper-synthesized up must be excluded
        assertThat(text).doesNotContain("python_gc_objects_collected_total");
        assertThat(text).doesNotContain("leaked_user");
        assertThat(text).doesNotContain("extra=\"bad\"");
        assertThat(text).doesNotContain("NaN");
        assertThat(text).doesNotContain("secret_token_metric");
        assertThat(text).doesNotContain("\nup ");
    }

    @Test
    void formatsPostgresMetricsWithEscapedLabelsBoundedStatesAndSourceTimestamp() {
        Map<String, Long> states = new LinkedHashMap<>();
        states.put("active", 1L);
        states.put("idle", 3L);
        states.put("custom\"weird\nstate", 2L);

        PostgresMetricsSnapshot snap = new PostgresMetricsSnapshot(
                "rail\"way\\db",
                100L, 4L, 5000L, 20L, 15L, 5L,
                9000L, 100L, 12_582_912L, 25L, states
        );

        Instant collectedAt = Instant.parse("2026-12-30T16:51:00.250Z");
        String text = PrometheusExpositionFilter.formatPostgresMetrics(snap, collectedAt);

        assertThat(text).contains("pg_up 1");
        assertThat(text).contains("pg_stat_database_xact_commit{datname=\"rail\\\"way\\\\db\"} 100");
        assertThat(text).contains("pg_stat_database_xact_rollback{datname=\"rail\\\"way\\\\db\"} 4");
        assertThat(text).contains("pg_stat_database_tup_fetched{datname=\"rail\\\"way\\\\db\"} 5000");
        assertThat(text).contains("pg_stat_database_blks_hit{datname=\"rail\\\"way\\\\db\"} 9000");
        assertThat(text).contains("pg_database_size_bytes{datname=\"rail\\\"way\\\\db\"} 12582912");
        assertThat(text).contains("pg_stat_activity_count{datname=\"rail\\\"way\\\\db\",state=\"active\"} 1");
        assertThat(text).contains("pg_stat_activity_count{datname=\"rail\\\"way\\\\db\",state=\"idle\"} 3");
        assertThat(text).contains("pg_stat_activity_count{datname=\"rail\\\"way\\\\db\",state=\"unknown\"} 2");
        assertThat(text).doesNotContain("custom");
        assertThat(text).contains("pg_settings_max_connections 25");
        assertThat(text).contains("energyiq_relay_source_collection_timestamp_seconds{source=\"postgres\"} " + collectedAt.getEpochSecond() + ".250");
    }

    @Test
    void disabledByDefaultReturnsDisabledAndStartsNoThreads() {
        PrivateMetricsRelayProperties props = new PrivateMetricsRelayProperties();
        assertThat(props.isEnabled()).isFalse();

        DataSource ds = mock(DataSource.class);
        PrivateMetricsRelayService svc = new PrivateMetricsRelayService(
                props, ds, "http://127.0.0.1:8000", Clock.systemUTC(), System::nanoTime
        );
        svc.start();
        try {
            assertThat(svc.getAiEngineMetrics().status()).isEqualTo(RelayStatus.DISABLED);
            assertThat(svc.getPostgresMetrics().status()).isEqualTo(RelayStatus.DISABLED);
            svc.runCollectionCycleSafely();
            assertThat(svc.getAiEngineMetrics().status()).isEqualTo(RelayStatus.DISABLED);
        } finally {
            svc.stop();
        }
        verifyNoInteractions(ds);
    }

    @Test
    void handlesRestartCounterResetsFailuresSizeCapAndCacheExpiry() throws IOException {
        AtomicInteger statusCode = new AtomicInteger(200);
        AtomicReference<String> bodyRef = new AtomicReference<>("""
                # TYPE energyiq_ai_http_requests_total counter
                energyiq_ai_http_requests_total{method="GET",path="/health/ready",status="200"} 100.0
                """);

        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/metrics", exchange -> {
            byte[] bytes = bodyRef.get().getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "text/plain; version=0.0.4");
            exchange.sendResponseHeaders(statusCode.get(), bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();

        try {
            int port = server.getAddress().getPort();
            PrivateMetricsRelayProperties props = new PrivateMetricsRelayProperties();
            props.setEnabled(true);
            props.setPollIntervalMs(10_000L);
            props.setStaleAfterMs(25_000L);
            props.setAiMaxResponseBytes(1_024);

            AtomicLong fakeNanos = new AtomicLong(1_000_000_000L);
            Instant t1 = Instant.parse("2026-12-30T17:00:00Z");
            AtomicReference<Instant> nowRef = new AtomicReference<>(t1);
            Clock fakeClock = new Clock() {
                @Override
                public ZoneOffset getZone() {
                    return ZoneOffset.UTC;
                }

                @Override
                public Clock withZone(java.time.ZoneId zone) {
                    return this;
                }

                @Override
                public Instant instant() {
                    return nowRef.get();
                }
            };

            PrivateMetricsRelayService svc = new PrivateMetricsRelayService(
                    props, mock(DataSource.class), "http://127.0.0.1:" + port, fakeClock, fakeNanos::get
            );

            // Restart behavior: starts empty -> UNAVAILABLE (503)
            assertThat(svc.getAiEngineMetrics().status()).isEqualTo(RelayStatus.UNAVAILABLE);

            // First valid collection -> FRESH (100.0)
            svc.collectAiEngineMetrics();
            RelayResult first = svc.getAiEngineMetrics();
            assertThat(first.status()).isEqualTo(RelayStatus.FRESH);
            assertThat(first.payload()).contains("100.0");
            assertThat(first.collectedAt()).isEqualTo(t1);

            // Counter reset after upstream restart: 100.0 -> 2.0 preserved verbatim!
            Instant t2 = t1.plusSeconds(10);
            nowRef.set(t2);
            fakeNanos.addAndGet(TimeUnit.SECONDS.toNanos(10));
            bodyRef.set("""
                    # TYPE energyiq_ai_http_requests_total counter
                    energyiq_ai_http_requests_total{method="GET",path="/health/ready",status="200"} 2.0
                    """);
            svc.collectAiEngineMetrics();
            RelayResult reset = svc.getAiEngineMetrics();
            assertThat(reset.status()).isEqualTo(RelayStatus.FRESH);
            assertThat(reset.payload()).contains("2.0");
            assertThat(reset.collectedAt()).isEqualTo(t2);

            // Oversized payload (>1024 bytes) fails safely without replacing valid cache
            bodyRef.set("# HELP process_cpu_seconds_total " + "x".repeat(2048) + "\nprocess_cpu_seconds_total 1\n");
            svc.runCollectionCycleSafely();
            assertThat(svc.getAiEngineMetrics().collectedAt()).isEqualTo(t2);

            // Upstream HTTP 500 failure + cache expiry (>25s) -> UNAVAILABLE (503)
            statusCode.set(500);
            bodyRef.set("error");
            fakeNanos.addAndGet(TimeUnit.SECONDS.toNanos(26));
            svc.runCollectionCycleSafely();
            assertThat(svc.getAiEngineMetrics().status()).isEqualTo(RelayStatus.UNAVAILABLE);
        } finally {
            server.stop(0);
        }
    }

    @Test
    void collectsPostgresCatalogInReadOnlyTransactionWithStatementTimeout() throws Exception {
        DataSource ds = mock(DataSource.class);
        Connection conn = mock(Connection.class);
        DatabaseMetaData meta = mock(DatabaseMetaData.class);
        Statement timeoutStmt = mock(Statement.class);

        PreparedStatement dbStatPs = mock(PreparedStatement.class);
        ResultSet dbStatRs = mock(ResultSet.class);
        PreparedStatement activityPs = mock(PreparedStatement.class);
        ResultSet activityRs = mock(ResultSet.class);
        PreparedStatement maxConnPs = mock(PreparedStatement.class);
        ResultSet maxConnRs = mock(ResultSet.class);
        PreparedStatement sizePs = mock(PreparedStatement.class);
        ResultSet sizeRs = mock(ResultSet.class);

        when(ds.getConnection()).thenReturn(conn);
        when(conn.getAutoCommit()).thenReturn(true);
        when(conn.isReadOnly()).thenReturn(false);
        when(conn.getMetaData()).thenReturn(meta);
        when(meta.getDatabaseProductName()).thenReturn("PostgreSQL");
        when(conn.createStatement()).thenReturn(timeoutStmt);

        when(conn.prepareStatement(anyString())).thenAnswer(inv -> {
            String sql = inv.getArgument(0, String.class);
            if (sql.contains("pg_stat_database")) return dbStatPs;
            if (sql.contains("pg_stat_activity")) return activityPs;
            if (sql.contains("max_connections")) return maxConnPs;
            return sizePs;
        });

        when(dbStatPs.executeQuery()).thenReturn(dbStatRs);
        when(dbStatRs.next()).thenReturn(true);
        when(dbStatRs.getString("datname")).thenReturn("railway");
        when(dbStatRs.getLong("xact_commit")).thenReturn(42L);
        when(dbStatRs.getLong("xact_rollback")).thenReturn(1L);
        when(dbStatRs.getLong("tup_fetched")).thenReturn(200L);
        when(dbStatRs.getLong("tup_inserted")).thenReturn(10L);
        when(dbStatRs.getLong("tup_updated")).thenReturn(5L);
        when(dbStatRs.getLong("tup_deleted")).thenReturn(2L);
        when(dbStatRs.getLong("blks_hit")).thenReturn(900L);
        when(dbStatRs.getLong("blks_read")).thenReturn(10L);

        when(activityPs.executeQuery()).thenReturn(activityRs);
        when(activityRs.next()).thenReturn(true, false);
        when(activityRs.getString("state")).thenReturn("active");
        when(activityRs.getLong("cnt")).thenReturn(1L);

        when(maxConnPs.executeQuery()).thenReturn(maxConnRs);
        when(maxConnRs.next()).thenReturn(true);
        when(maxConnRs.getLong(1)).thenReturn(25L);

        when(sizePs.executeQuery()).thenReturn(sizeRs);
        when(sizeRs.next()).thenReturn(true);
        when(sizeRs.getLong(1)).thenReturn(8_388_608L);

        PrivateMetricsRelayProperties props = new PrivateMetricsRelayProperties();
        props.setEnabled(true);
        props.setDbStatementTimeoutMs(1_500);

        PrivateMetricsRelayService svc = new PrivateMetricsRelayService(
                props, ds, "http://127.0.0.1:8000", Clock.fixed(Instant.parse("2026-12-30T17:10:00Z"), ZoneOffset.UTC), () -> 10_000_000L
        );

        svc.collectPostgresMetrics();
        RelayResult res = svc.getPostgresMetrics();

        assertThat(res.status()).isEqualTo(RelayStatus.FRESH);
        assertThat(res.payload()).contains("pg_stat_database_xact_commit{datname=\"railway\"} 42");
        assertThat(res.payload()).contains("pg_stat_activity_count{datname=\"railway\",state=\"active\"} 1");
        assertThat(res.payload()).contains("pg_settings_max_connections 25");

        verify(conn).setReadOnly(true);
        verify(conn).setAutoCommit(false);
        verify(timeoutStmt).execute("SET LOCAL statement_timeout = '1500ms'");
        verify(timeoutStmt).execute("SET LOCAL lock_timeout = '1000ms'");
        verify(dbStatPs).setQueryTimeout(anyInt());
        verify(conn).commit();
        verify(conn, never()).rollback();
    }

    @Test
    void abortsStalledAiEngineBodyWithinTotalDeadline() throws IOException {
        java.util.concurrent.CountDownLatch releaseHandler = new java.util.concurrent.CountDownLatch(1);
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/metrics", exchange -> {
            byte[] header = "# TYPE process_cpu_seconds_total counter\n".getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "text/plain; version=0.0.4");
            exchange.sendResponseHeaders(200, 0); // chunked: headers sent immediately, body stalls
            var out = exchange.getResponseBody();
            out.write(header);
            out.flush();
            try {
                releaseHandler.await(5, TimeUnit.SECONDS);
            } catch (InterruptedException ignored) {
                Thread.currentThread().interrupt();
            }
            try {
                out.close();
            } catch (IOException ignored) {
                // aborted by client timeout
            }
        });
        server.start();

        try {
            PrivateMetricsRelayProperties props = new PrivateMetricsRelayProperties();
            props.setEnabled(true);
            props.setAiConnectTimeoutMs(500L);
            props.setAiReadTimeoutMs(500L);
            props.setAiTotalTimeoutMs(700L);

            PrivateMetricsRelayService svc = new PrivateMetricsRelayService(
                    props, mock(DataSource.class), "http://127.0.0.1:" + server.getAddress().getPort(),
                    Clock.systemUTC(), System::nanoTime
            );
            long startNs = System.nanoTime();
            try {
                svc.runCollectionCycleSafely();
            } finally {
                long elapsedMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startNs);
                assertThat(elapsedMs).isLessThan(2_500L);
                assertThat(svc.getAiCollectionFailures()).isEqualTo(1L);
                assertThat(svc.getAiEngineMetrics().status()).isEqualTo(RelayStatus.UNAVAILABLE);
                releaseHandler.countDown();
                svc.stop();
            }
        } finally {
            server.stop(0);
        }
    }

    @Test
    void skipsOverlappingPostgresCollectionInsteadOfQueueingUnboundedTasks() throws Exception {
        java.util.concurrent.CountDownLatch entered = new java.util.concurrent.CountDownLatch(1);
        java.util.concurrent.CountDownLatch release = new java.util.concurrent.CountDownLatch(1);

        DataSource ds = mock(DataSource.class);
        java.util.concurrent.atomic.AtomicBoolean released = new java.util.concurrent.atomic.AtomicBoolean(false);
        when(ds.getConnection()).thenAnswer(inv -> {
            entered.countDown();
            // Simulate an uninterruptible JDBC socket read until explicitly released
            long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
            while (!released.get() && System.nanoTime() < deadline) {
                try {
                    release.await(50, TimeUnit.MILLISECONDS);
                } catch (InterruptedException ignored) {
                    // keep blocking like an uninterruptible socket read
                }
            }
            throw new java.sql.SQLException("simulated stall release");
        });

        PrivateMetricsRelayProperties props = new PrivateMetricsRelayProperties();
        props.setEnabled(true);
        props.setDbAcquireTimeoutMs(200L);
        props.setDbStatementTimeoutMs(100);

        PrivateMetricsRelayService svc = new PrivateMetricsRelayService(
                props, ds, "http://127.0.0.1:1", Clock.systemUTC(), System::nanoTime
        );
        try {
            // First call stalls inside getConnection() and times out after ~300ms
            svc.runCollectionCycleSafely();
            assertThat(entered.await(1, TimeUnit.SECONDS)).isTrue();
            assertThat(svc.getPgCollectionFailures()).isEqualTo(1L);

            // Second and third cycles while first JDBC call is still blocked MUST skip immediately (0 queue buildup)
            svc.runCollectionCycleSafely();
            svc.runCollectionCycleSafely();
            assertThat(svc.getPgSkippedWhileBusy()).isEqualTo(2L);
            assertThat(svc.getPostgresMetrics().status()).isEqualTo(RelayStatus.UNAVAILABLE);
        } finally {
            released.set(true);
            release.countDown();
            svc.stop();
        }
    }

    @Test
    void filtersNewAiObservabilityLlmAndOptimizationMetricsWhileBlockingUnknownLabels() {
        String raw = """
                # HELP energyiq_ai_operations_total Total logical AI operations
                # TYPE energyiq_ai_operations_total counter
                energyiq_ai_operations_total{operation="advisor",status="success"} 5.0
                energyiq_ai_operations_total{operation="advisor",status="success",prompt="leak"} 9.0
                # HELP energyiq_ai_llm_tokens_total Provider-reported tokens
                # TYPE energyiq_ai_llm_tokens_total counter
                energyiq_ai_llm_tokens_total{provider="groq",model="openai/gpt-oss-20b",type="input"} 420.0
                energyiq_ai_llm_tokens_total{provider="groq",model="openai/gpt-oss-20b",type="output"} 110.0
                # HELP energyiq_ai_optimization_last_savings_currency Latest simulated savings
                # TYPE energyiq_ai_optimization_last_savings_currency gauge
                energyiq_ai_optimization_last_savings_currency 145.5
                # HELP energyiq_ai_models_available Model availability
                # TYPE energyiq_ai_models_available gauge
                energyiq_ai_models_available 1.0
                # HELP energyiq_ai_provider_configured Provider config readiness
                # TYPE energyiq_ai_provider_configured gauge
                energyiq_ai_provider_configured{provider="groq"} 1.0
                energyiq_ai_secret_prompt_total{content="forbidden"} 1.0
                """;
        Instant collectedAt = Instant.parse("2027-01-02T05:00:00Z");
        FilteredPayload filtered = PrometheusExpositionFilter.filterAiEnginePayload(raw, collectedAt);
        String text = filtered.expositionText();

        assertThat(filtered.sampleCount()).isEqualTo(6);
        assertThat(text).contains("energyiq_ai_operations_total{operation=\"advisor\",status=\"success\"} 5.0");
        assertThat(text).contains("energyiq_ai_llm_tokens_total{provider=\"groq\",model=\"openai/gpt-oss-20b\",type=\"input\"} 420.0");
        assertThat(text).contains("energyiq_ai_llm_tokens_total{provider=\"groq\",model=\"openai/gpt-oss-20b\",type=\"output\"} 110.0");
        assertThat(text).contains("energyiq_ai_optimization_last_savings_currency 145.5");
        assertThat(text).contains("energyiq_ai_models_available 1.0");
        assertThat(text).contains("energyiq_ai_provider_configured{provider=\"groq\"} 1.0");
        assertThat(text).doesNotContain("prompt=\"leak\"");
        assertThat(text).doesNotContain("energyiq_ai_secret_prompt_total");
    }

    @Test
    void filtersStreamingTtftCostAndRuntimeInfoMetricsWhileDroppingDisallowedLabels() {
        String raw = """
                # HELP energyiq_ai_llm_equivalent_cost_usd_total Estimated equivalent paid cost
                # TYPE energyiq_ai_llm_equivalent_cost_usd_total counter
                energyiq_ai_llm_equivalent_cost_usd_total{provider="groq",model="openai/gpt-oss-20b",token_type="input"} 0.00055386
                energyiq_ai_llm_equivalent_cost_usd_total{provider="groq",model="openai/gpt-oss-20b",token_type="input",user="alice"} 0.99
                # HELP energyiq_ai_llm_ttft_seconds Time to first visible content token
                # TYPE energyiq_ai_llm_ttft_seconds histogram
                energyiq_ai_llm_ttft_seconds_bucket{le="0.25",provider="groq",model="openai/gpt-oss-20b"} 2.0
                energyiq_ai_llm_ttft_seconds_bucket{le="+Inf",provider="groq",model="openai/gpt-oss-20b"} 2.0
                energyiq_ai_llm_ttft_seconds_sum{provider="groq",model="openai/gpt-oss-20b"} 0.36
                energyiq_ai_llm_ttft_seconds_count{provider="groq",model="openai/gpt-oss-20b"} 2.0
                # HELP energyiq_ai_llm_stream_errors_total Streaming errors
                # TYPE energyiq_ai_llm_stream_errors_total counter
                energyiq_ai_llm_stream_errors_total{provider="groq",reason="timeout"} 1.0
                # HELP energyiq_ai_llm_stream_cancellations_total Stream cancellations
                # TYPE energyiq_ai_llm_stream_cancellations_total counter
                energyiq_ai_llm_stream_cancellations_total{provider="groq"} 1.0
                # HELP energyiq_ai_runtime_info Configured runtime info
                # TYPE energyiq_ai_runtime_info gauge
                energyiq_ai_runtime_info{provider="Groq",model="openai/gpt-oss-20b",model_display_name="GPT-OSS-20B",model_developer="OpenAI",inference_mode="Streaming",billing_tier="Free Tier",pricing_verified_date="2027-01-02"} 1.0
                energyiq_ai_runtime_info{provider="Groq",model="openai/gpt-oss-20b",model_display_name="GPT-OSS-20B",model_developer="OpenAI",inference_mode="Streaming",billing_tier="Free Tier",pricing_verified_date="2027-01-02",secret="bad"} 1.0
                # HELP energyiq_ai_last_inference_info Last successful inference metadata
                # TYPE energyiq_ai_last_inference_info gauge
                energyiq_ai_last_inference_info{provider="Groq",model="openai/gpt-oss-20b",model_display_name="GPT-OSS-20B",model_developer="OpenAI",inference_mode="Streaming"} 1.0
                # HELP energyiq_ai_last_success_timestamp_seconds Last success timestamp
                # TYPE energyiq_ai_last_success_timestamp_seconds gauge
                energyiq_ai_last_success_timestamp_seconds 1798872000.0
                """;

        Instant collectedAt = Instant.parse("2027-01-02T06:40:00Z");
        FilteredPayload filtered = PrometheusExpositionFilter.filterAiEnginePayload(raw, collectedAt);
        String text = filtered.expositionText();

        assertThat(filtered.sampleCount()).isEqualTo(10);
        assertThat(text).contains("energyiq_ai_llm_equivalent_cost_usd_total{provider=\"groq\",model=\"openai/gpt-oss-20b\",token_type=\"input\"} 0.00055386");
        assertThat(text).contains("energyiq_ai_llm_ttft_seconds_bucket{le=\"+Inf\",provider=\"groq\",model=\"openai/gpt-oss-20b\"} 2.0");
        assertThat(text).contains("energyiq_ai_llm_ttft_seconds_sum{provider=\"groq\",model=\"openai/gpt-oss-20b\"} 0.36");
        assertThat(text).contains("energyiq_ai_llm_ttft_seconds_count{provider=\"groq\",model=\"openai/gpt-oss-20b\"} 2.0");
        assertThat(text).contains("energyiq_ai_llm_stream_errors_total{provider=\"groq\",reason=\"timeout\"} 1.0");
        assertThat(text).contains("energyiq_ai_llm_stream_cancellations_total{provider=\"groq\"} 1.0");
        assertThat(text).contains("energyiq_ai_runtime_info{provider=\"Groq\"");
        assertThat(text).contains("energyiq_ai_last_inference_info{provider=\"Groq\"");
        assertThat(text).contains("energyiq_ai_last_success_timestamp_seconds 1798872000.0");
        assertThat(text).doesNotContain("user=\"alice\"");
        assertThat(text).doesNotContain("secret=\"bad\"");
    }
}
