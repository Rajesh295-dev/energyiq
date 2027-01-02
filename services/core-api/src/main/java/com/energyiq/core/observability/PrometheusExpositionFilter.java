package com.energyiq.core.observability;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Pure Prometheus text exposition (0.0.4) filter and formatter enforcing strict
 * metric-name and label-key allowlists while preserving native metric names,
 * monotonic counter semantics (including resets), and histogram bucket labels.
 */
public final class PrometheusExpositionFilter {

    private static final int MAX_EMITTED_LINES = 1_000;
    private static final Pattern SAMPLE_PATTERN = Pattern.compile(
            "^([a-zA-Z_:][a-zA-Z0-9_:]*)(?:\\{([^}]*)\\})?\\s+(\\S+)(?:\\s+(\\d+))?$"
    );
    private static final Pattern LABEL_PAIR_PATTERN = Pattern.compile(
            "([a-zA-Z_][a-zA-Z0-9_]*)=\"((?:\\\\.|[^\"\\\\])*)\""
    );
    private static final Pattern NUMERIC_VALUE_PATTERN = Pattern.compile(
            "^[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?$"
    );

    static final Set<String> AI_ALLOWED_FAMILIES = Set.of(
            "process_cpu_seconds_total",
            "process_resident_memory_bytes",
            "process_open_fds",
            "energyiq_ai_ready",
            "energyiq_ai_http_requests_total",
            "energyiq_ai_http_errors_total",
            "energyiq_ai_http_request_duration_seconds",
            "energyiq_ai_operations_total",
            "energyiq_ai_operation_duration_seconds",
            "energyiq_ai_active_requests",
            "energyiq_ai_llm_calls_total",
            "energyiq_ai_llm_call_duration_seconds",
            "energyiq_ai_llm_fallbacks_total",
            "energyiq_ai_llm_tokens_total",
            "energyiq_ai_llm_tokens_per_request",
            "energyiq_ai_advisor_queries_total",
            "energyiq_ai_recommendations_total",
            "energyiq_ai_optimization_estimated_savings_currency_total",
            "energyiq_ai_optimization_last_savings_currency",
            "energyiq_ai_optimization_estimated_energy_savings_kwh_total",
            "energyiq_ai_optimization_last_energy_savings_kwh",
            "energyiq_ai_optimization_last_peak_reduction_kw",
            "energyiq_ai_optimization_constraints_violated_total",
            "energyiq_ai_models_available",
            "energyiq_ai_models_artifact_bytes",
            "energyiq_ai_provider_configured",
            "energyiq_ai_provider_last_call_success",
            "energyiq_ai_llm_equivalent_cost_usd_total",
            "energyiq_ai_llm_ttft_seconds",
            "energyiq_ai_llm_stream_errors_total",
            "energyiq_ai_llm_stream_cancellations_total",
            "energyiq_ai_runtime_info",
            "energyiq_ai_last_inference_info",
            "energyiq_ai_last_success_timestamp_seconds"
    );

    private static final Map<String, Set<String>> AI_ALLOWED_LABELS = Map.ofEntries(
            Map.entry("process_cpu_seconds_total", Set.of()),
            Map.entry("process_resident_memory_bytes", Set.of()),
            Map.entry("process_open_fds", Set.of()),
            Map.entry("energyiq_ai_ready", Set.of()),
            Map.entry("energyiq_ai_http_requests_total", Set.of("method", "path", "status")),
            Map.entry("energyiq_ai_http_errors_total", Set.of("method", "path")),
            Map.entry("energyiq_ai_http_request_duration_seconds_bucket", Set.of("method", "path", "le")),
            Map.entry("energyiq_ai_http_request_duration_seconds_sum", Set.of("method", "path")),
            Map.entry("energyiq_ai_http_request_duration_seconds_count", Set.of("method", "path")),
            Map.entry("energyiq_ai_operations_total", Set.of("operation", "status")),
            Map.entry("energyiq_ai_operation_duration_seconds_bucket", Set.of("operation", "le")),
            Map.entry("energyiq_ai_operation_duration_seconds_sum", Set.of("operation")),
            Map.entry("energyiq_ai_operation_duration_seconds_count", Set.of("operation")),
            Map.entry("energyiq_ai_active_requests", Set.of("operation")),
            Map.entry("energyiq_ai_llm_calls_total", Set.of("provider", "model", "outcome")),
            Map.entry("energyiq_ai_llm_call_duration_seconds_bucket", Set.of("provider", "model", "le")),
            Map.entry("energyiq_ai_llm_call_duration_seconds_sum", Set.of("provider", "model")),
            Map.entry("energyiq_ai_llm_call_duration_seconds_count", Set.of("provider", "model")),
            Map.entry("energyiq_ai_llm_fallbacks_total", Set.of("reason")),
            Map.entry("energyiq_ai_llm_tokens_total", Set.of("provider", "model", "type")),
            Map.entry("energyiq_ai_llm_tokens_per_request_bucket", Set.of("provider", "model", "le")),
            Map.entry("energyiq_ai_llm_tokens_per_request_sum", Set.of("provider", "model")),
            Map.entry("energyiq_ai_llm_tokens_per_request_count", Set.of("provider", "model")),
            Map.entry("energyiq_ai_advisor_queries_total", Set.of("mode", "outcome")),
            Map.entry("energyiq_ai_recommendations_total", Set.of("type")),
            Map.entry("energyiq_ai_optimization_estimated_savings_currency_total", Set.of()),
            Map.entry("energyiq_ai_optimization_last_savings_currency", Set.of()),
            Map.entry("energyiq_ai_optimization_estimated_energy_savings_kwh_total", Set.of()),
            Map.entry("energyiq_ai_optimization_last_energy_savings_kwh", Set.of()),
            Map.entry("energyiq_ai_optimization_last_peak_reduction_kw", Set.of()),
            Map.entry("energyiq_ai_optimization_constraints_violated_total", Set.of()),
            Map.entry("energyiq_ai_models_available", Set.of()),
            Map.entry("energyiq_ai_models_artifact_bytes", Set.of()),
            Map.entry("energyiq_ai_provider_configured", Set.of("provider")),
            Map.entry("energyiq_ai_provider_last_call_success", Set.of("provider")),
            Map.entry("energyiq_ai_llm_equivalent_cost_usd_total", Set.of("provider", "model", "token_type")),
            Map.entry("energyiq_ai_llm_ttft_seconds_bucket", Set.of("provider", "model", "le")),
            Map.entry("energyiq_ai_llm_ttft_seconds_sum", Set.of("provider", "model")),
            Map.entry("energyiq_ai_llm_ttft_seconds_count", Set.of("provider", "model")),
            Map.entry("energyiq_ai_llm_stream_errors_total", Set.of("provider", "reason")),
            Map.entry("energyiq_ai_llm_stream_cancellations_total", Set.of("provider")),
            Map.entry("energyiq_ai_runtime_info", Set.of("provider", "model", "model_display_name", "model_developer", "inference_mode", "billing_tier", "pricing_verified_date")),
            Map.entry("energyiq_ai_last_inference_info", Set.of("provider", "model", "model_display_name", "model_developer", "inference_mode")),
            Map.entry("energyiq_ai_last_success_timestamp_seconds", Set.of())
    );

    static final Set<String> ALLOWED_PG_STATES = Set.of(
            "active",
            "idle",
            "idle in transaction",
            "idle in transaction (aborted)",
            "fastpath function call",
            "disabled",
            "unknown"
    );

    private PrometheusExpositionFilter() {
    }

    public record FilteredPayload(String expositionText, int sampleCount) {
    }

    public record PostgresMetricsSnapshot(
            String databaseName,
            long xactCommit,
            long xactRollback,
            long tupFetched,
            long tupInserted,
            long tupUpdated,
            long tupDeleted,
            long blksHit,
            long blksRead,
            long databaseSizeBytes,
            long maxConnections,
            Map<String, Long> activityCountByState
    ) {
    }

    /**
     * Filters raw AI Engine `/metrics` text down to strictly allowlisted metric families and
     * label keys, preserving original values and appending explicit source collection timestamp.
     */
    public static FilteredPayload filterAiEnginePayload(String rawExposition, Instant collectedAt) {
        if (rawExposition == null || rawExposition.isBlank()) {
            return new FilteredPayload("", 0);
        }

        StringBuilder out = new StringBuilder(Math.min(rawExposition.length(), 8192) + 256);
        int emittedLines = 0;
        int sampleCount = 0;

        String[] lines = rawExposition.split("\\r?\\n");
        for (String line : lines) {
            if (emittedLines >= MAX_EMITTED_LINES) {
                break;
            }
            if (line.isEmpty()) {
                continue;
            }
            if (line.startsWith("# HELP ")) {
                String name = extractMetaMetricName(line, "# HELP ".length());
                if (name != null && AI_ALLOWED_FAMILIES.contains(name)) {
                    out.append(line).append('\n');
                    emittedLines++;
                }
                continue;
            }
            if (line.startsWith("# TYPE ")) {
                String name = extractMetaMetricName(line, "# TYPE ".length());
                if (name != null && AI_ALLOWED_FAMILIES.contains(name)) {
                    out.append(line).append('\n');
                    emittedLines++;
                }
                continue;
            }
            if (line.startsWith("#")) {
                continue;
            }

            Matcher matcher = SAMPLE_PATTERN.matcher(line);
            if (!matcher.matches()) {
                continue;
            }
            String metricName = matcher.group(1);
            Set<String> allowedLabels = AI_ALLOWED_LABELS.get(metricName);
            if (allowedLabels == null) {
                continue;
            }
            String value = matcher.group(3);
            if (!isValidSampleValue(value)) {
                continue;
            }
            String rawLabels = matcher.group(2);
            String sanitizedLabels = filterAndFormatLabels(rawLabels, allowedLabels);
            if (sanitizedLabels == null) {
                continue;
            }

            out.append(metricName);
            if (!sanitizedLabels.isEmpty()) {
                out.append('{').append(sanitizedLabels).append('}');
            }
            out.append(' ').append(value).append('\n');
            emittedLines++;
            sampleCount++;
        }

        if (sampleCount == 0) {
            return new FilteredPayload("", 0);
        }

        appendSourceCollectionTimestamp(out, "ai-engine", collectedAt);
        return new FilteredPayload(out.toString(), sampleCount);
    }

    /**
     * Formats collected PostgreSQL catalog metrics using native `postgres-exporter` metric names,
     * types, and escaped labels, plus an explicit source collection timestamp.
     */
    public static String formatPostgresMetrics(PostgresMetricsSnapshot snap, Instant collectedAt) {
        String dbLabel = "datname=\"" + escapeLabelValue(snap.databaseName()) + "\"";
        StringBuilder out = new StringBuilder(2048);

        out.append("# HELP pg_up Whether the last scrape of metrics from PostgreSQL was able to connect to the server (1 for yes, 0 for no).\n");
        out.append("# TYPE pg_up gauge\n");
        out.append("pg_up 1\n");

        appendCounter(out, "pg_stat_database_xact_commit",
                "Number of transactions in this database that have been committed", dbLabel, snap.xactCommit());
        appendCounter(out, "pg_stat_database_xact_rollback",
                "Number of transactions in this database that have been rolled back", dbLabel, snap.xactRollback());
        appendCounter(out, "pg_stat_database_tup_fetched",
                "Number of rows fetched by queries in this database", dbLabel, snap.tupFetched());
        appendCounter(out, "pg_stat_database_tup_inserted",
                "Number of rows inserted by queries in this database", dbLabel, snap.tupInserted());
        appendCounter(out, "pg_stat_database_tup_updated",
                "Number of rows updated by queries in this database", dbLabel, snap.tupUpdated());
        appendCounter(out, "pg_stat_database_tup_deleted",
                "Number of rows deleted by queries in this database", dbLabel, snap.tupDeleted());
        appendCounter(out, "pg_stat_database_blks_hit",
                "Number of times disk blocks were found already in the buffer cache", dbLabel, snap.blksHit());
        appendCounter(out, "pg_stat_database_blks_read",
                "Number of disk blocks read in this database", dbLabel, snap.blksRead());

        out.append("# HELP pg_database_size_bytes Disk space used by the database\n");
        out.append("# TYPE pg_database_size_bytes gauge\n");
        out.append("pg_database_size_bytes{").append(dbLabel).append("} ").append(snap.databaseSizeBytes()).append('\n');

        out.append("# HELP pg_stat_activity_count number of connections in this state\n");
        out.append("# TYPE pg_stat_activity_count gauge\n");
        Map<String, Long> normalizedStates = new LinkedHashMap<>();
        for (Map.Entry<String, Long> entry : snap.activityCountByState().entrySet()) {
            String rawState = entry.getKey() == null ? "unknown" : entry.getKey().trim().toLowerCase(Locale.ROOT);
            String state = ALLOWED_PG_STATES.contains(rawState) ? rawState : "unknown";
            normalizedStates.merge(state, Math.max(0L, entry.getValue()), Long::sum);
        }
        for (Map.Entry<String, Long> entry : normalizedStates.entrySet()) {
            out.append("pg_stat_activity_count{")
                    .append(dbLabel)
                    .append(",state=\"")
                    .append(escapeLabelValue(entry.getKey()))
                    .append("\"} ")
                    .append(entry.getValue())
                    .append('\n');
        }

        out.append("# HELP pg_settings_max_connections Sets the maximum number of concurrent connections.\n");
        out.append("# TYPE pg_settings_max_connections gauge\n");
        out.append("pg_settings_max_connections ").append(snap.maxConnections()).append('\n');

        appendSourceCollectionTimestamp(out, "postgres", collectedAt);
        return out.toString();
    }

    public static String escapeLabelValue(String raw) {
        if (raw == null || raw.isEmpty()) {
            return "";
        }
        StringBuilder sb = new StringBuilder(raw.length());
        for (int i = 0; i < raw.length(); i++) {
            char c = raw.charAt(i);
            switch (c) {
                case '\\' -> sb.append("\\\\");
                case '"' -> sb.append("\\\"");
                case '\n' -> sb.append("\\n");
                case '\r' -> { /* strip CR */ }
                default -> sb.append(c);
            }
        }
        return sb.toString();
    }

    private static void appendCounter(StringBuilder out, String name, String help, String label, long value) {
        out.append("# HELP ").append(name).append(' ').append(help).append('\n');
        out.append("# TYPE ").append(name).append(" counter\n");
        out.append(name).append('{').append(label).append("} ").append(value).append('\n');
    }

    private static void appendSourceCollectionTimestamp(StringBuilder out, String source, Instant collectedAt) {
        double epochSeconds = collectedAt.getEpochSecond() + (collectedAt.getNano() / 1_000_000_000.0);
        out.append("# HELP energyiq_relay_source_collection_timestamp_seconds Unix epoch timestamp of last successful upstream collection by core-api relay.\n");
        out.append("# TYPE energyiq_relay_source_collection_timestamp_seconds gauge\n");
        out.append("energyiq_relay_source_collection_timestamp_seconds{source=\"")
                .append(escapeLabelValue(source))
                .append("\"} ")
                .append(String.format(Locale.ROOT, "%.3f", epochSeconds))
                .append('\n');
    }

    private static String extractMetaMetricName(String line, int prefixLen) {
        int end = line.indexOf(' ', prefixLen);
        if (end <= prefixLen) {
            return null;
        }
        return line.substring(prefixLen, end);
    }

    private static boolean isValidSampleValue(String value) {
        if ("+Inf".equals(value) || "Inf".equals(value) || "NaN".equals(value) || "-Inf".equals(value)) {
            return false;
        }
        return NUMERIC_VALUE_PATTERN.matcher(value).matches();
    }

    /**
     * Parses label pairs and strictly rejects samples containing ANY disallowed label key
     * (never silently drops keys in a way that could collapse distinct series together).
     */
    private static String filterAndFormatLabels(String rawLabels, Set<String> allowedLabels) {
        if (rawLabels == null || rawLabels.isBlank()) {
            return "";
        }
        if (allowedLabels.isEmpty()) {
            return null;
        }
        StringBuilder out = new StringBuilder(rawLabels.length());
        Matcher lm = LABEL_PAIR_PATTERN.matcher(rawLabels);
        int pos = 0;
        boolean first = true;
        while (lm.find()) {
            String between = rawLabels.substring(pos, lm.start()).trim();
            if (!between.isEmpty() && !",".equals(between)) {
                return null;
            }
            String key = lm.group(1);
            String val = lm.group(2);
            if (!allowedLabels.contains(key)) {
                return null;
            }
            if (!first) {
                out.append(',');
            }
            out.append(key).append("=\"").append(val).append('"');
            first = false;
            pos = lm.end();
        }
        String trailing = rawLabels.substring(pos).trim();
        if (!trailing.isEmpty() && !",".equals(trailing)) {
            return null;
        }
        return out.toString();
    }
}
