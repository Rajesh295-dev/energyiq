package com.energyiq.core.observability;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

/**
 * Publishes an isolated, allowlisted, sanitized domain event stream to Grafana Loki OSS
 * (`stream="public_events"`) when `LOKI_PUSH_URL` is configured. Never forwards raw container
 * logs, session IDs, IP addresses, credentials, connection strings, or stack traces.
 */
@Component
public class PublicEventLogPublisher {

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

    private static final Pattern CONTROL_CHARS = Pattern.compile("[\\r\\n\\t\\p{Cntrl}]+");
    private static final Pattern SESSION_ID_PATTERN = Pattern.compile("\\bs-[a-zA-Z0-9_-]{8,}\\b");
    private static final Pattern IPV4_PATTERN = Pattern.compile("\\b\\d{1,3}(?:\\.\\d{1,3}){3}\\b");
    private static final Pattern SENSITIVE_KV_PATTERN =
            Pattern.compile("(?i)\\b(password|secret|token|authorization|dsn|jdbc:|postgresql://)[^\\s,;]*");

    private final ArrayBlockingQueue<QueuedEvent> queue = new ArrayBlockingQueue<>(MAX_QUEUE_SIZE);
    private final ObjectMapper objectMapper;
    private final RestClient restClient;
    private final boolean enabled;
    private final java.util.concurrent.atomic.AtomicInteger consecutiveFlushFailures =
            new java.util.concurrent.atomic.AtomicInteger(0);
    private final java.util.concurrent.atomic.AtomicReference<Instant> lastFlushSuccessAt =
            new java.util.concurrent.atomic.AtomicReference<>(null);
    private ScheduledExecutorService flusher;

    @Autowired
    public PublicEventLogPublisher(
            ObjectMapper objectMapper,
            RestClient.Builder builder,
            @Value("${energyiq.observability.loki-push-url:}") String lokiPushUrl
    ) {
        this(objectMapper, builder, lokiPushUrl, true);
    }

    PublicEventLogPublisher(
            ObjectMapper objectMapper,
            RestClient.Builder builder,
            String lokiPushUrl,
            boolean configureTimeouts
    ) {
        this.objectMapper = objectMapper;
        String trimmed = lokiPushUrl == null ? "" : lokiPushUrl.trim();
        this.enabled = !trimmed.isEmpty();
        if (this.enabled) {
            RestClient.Builder configured = builder.baseUrl(trimmed);
            if (configureTimeouts) {
                SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
                factory.setConnectTimeout(Duration.ofMillis(500));
                factory.setReadTimeout(Duration.ofMillis(1000));
                configured = configured.requestFactory(factory);
            }
            this.restClient = configured.build();
        } else {
            this.restClient = null;
        }
    }

    @PostConstruct
    void start() {
        if (!enabled) {
            return;
        }
        this.flusher = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread t = new Thread(r, "energyiq-loki-publisher");
            t.setDaemon(true);
            return t;
        });
        this.flusher.scheduleWithFixedDelay(this::flushBatch, 2, 2, TimeUnit.SECONDS);
        publish(Channel.SYSTEM_HEALTH, Level.INFO, "Core API initialized; sanitized public event stream active.");
    }

    @PreDestroy
    void stop() {
        if (flusher != null) {
            flusher.shutdownNow();
        }
    }

    public boolean isEnabled() {
        return enabled;
    }

    public int getConsecutiveFlushFailures() {
        return consecutiveFlushFailures.get();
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
            queue.offer(new QueuedEvent(channel, level, tsNs, sanitized));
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

    void flushBatch() {
        if (!enabled || restClient == null || queue.isEmpty()) {
            return;
        }
        List<QueuedEvent> batch = new ArrayList<>(MAX_BATCH_SIZE);
        queue.drainTo(batch, MAX_BATCH_SIZE);
        if (batch.isEmpty()) {
            return;
        }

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

        try {
            String json = objectMapper.writeValueAsString(Map.of("streams", streams));
            restClient.post()
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(json)
                    .retrieve()
                    .toBodilessEntity();
            int priorFailures = consecutiveFlushFailures.getAndSet(0);
            lastFlushSuccessAt.set(Instant.now());
            if (priorFailures > 0) {
                publish(
                        Channel.SYSTEM_HEALTH,
                        Level.WARN,
                        "Loki event stream recovered after " + priorFailures + " failed flush attempt(s)."
                );
            }
        } catch (Exception ignored) {
            consecutiveFlushFailures.incrementAndGet();
            // Non-blocking: Loki unavailability must never disrupt simulation or API availability.
        }
    }
}
