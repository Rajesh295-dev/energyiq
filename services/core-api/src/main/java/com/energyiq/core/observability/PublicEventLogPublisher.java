package com.energyiq.core.observability;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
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

    private static final Pattern CONTROL_CHARS = Pattern.compile("[\\r\\n\\t\\p{Cntrl}]+");
    private static final Pattern SESSION_ID_PATTERN = Pattern.compile("\\bs-[a-zA-Z0-9_-]{8,}\\b");
    private static final Pattern IPV4_PATTERN = Pattern.compile("\\b\\d{1,3}(?:\\.\\d{1,3}){3}\\b");
    private static final Pattern SENSITIVE_KV_PATTERN =
            Pattern.compile("(?i)\\b(password|secret|token|authorization|dsn|jdbc:|postgresql://)[^\\s,;]*");

    private final ArrayBlockingQueue<QueuedEvent> queue = new ArrayBlockingQueue<>(MAX_QUEUE_SIZE);
    private final ObjectMapper objectMapper;
    private final RestClient restClient;
    private final boolean enabled;
    private final boolean basicAuthEnabled;
    private final boolean configurationError;
    private final java.util.concurrent.atomic.AtomicInteger consecutiveFlushFailures =
            new java.util.concurrent.atomic.AtomicInteger(0);
    private final java.util.concurrent.atomic.AtomicReference<Instant> lastFlushSuccessAt =
            new java.util.concurrent.atomic.AtomicReference<>(null);
    private ScheduledExecutorService flusher;

    @Autowired
    public PublicEventLogPublisher(
            ObjectMapper objectMapper,
            RestClient.Builder builder,
            @Value("${energyiq.observability.loki-push-url:}") String lokiPushUrl,
            @Value("${energyiq.observability.loki-username:}") String lokiUsername,
            @Value("${energyiq.observability.loki-write-token:}") String lokiWriteToken
    ) {
        this(objectMapper, builder, lokiPushUrl, lokiUsername, lokiWriteToken, true);
    }

    PublicEventLogPublisher(
            ObjectMapper objectMapper,
            RestClient.Builder builder,
            String lokiPushUrl
    ) {
        this(objectMapper, builder, lokiPushUrl, "", "", true);
    }

    PublicEventLogPublisher(
            ObjectMapper objectMapper,
            RestClient.Builder builder,
            String lokiPushUrl,
            boolean configureTimeouts
    ) {
        this(objectMapper, builder, lokiPushUrl, "", "", configureTimeouts);
    }

    PublicEventLogPublisher(
            ObjectMapper objectMapper,
            RestClient.Builder builder,
            String lokiPushUrl,
            String lokiUsername,
            String lokiWriteToken,
            boolean configureTimeouts
    ) {
        this.objectMapper = objectMapper;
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
            this.restClient = null;
        } else if (partialAuth) {
            this.enabled = false;
            this.basicAuthEnabled = false;
            this.configurationError = true;
            this.restClient = null;
            String missingVar = hasUser ? "LOKI_WRITE_TOKEN" : "LOKI_USERNAME";
            log.warn("Loki publisher disabled safely: partial cloud credentials detected ({} is missing).", missingVar);
        } else {
            this.enabled = true;
            this.basicAuthEnabled = hasUser;
            this.configurationError = false;
            RestClient.Builder configured = builder.baseUrl(trimmedUrl);
            if (this.basicAuthEnabled) {
                String credentials = trimmedUser + ":" + trimmedToken;
                String encoded = Base64.getEncoder().encodeToString(credentials.getBytes(StandardCharsets.UTF_8));
                configured = configured.defaultHeader(HttpHeaders.AUTHORIZATION, "Basic " + encoded);
            }
            if (configureTimeouts) {
                SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
                factory.setConnectTimeout(Duration.ofMillis(500));
                factory.setReadTimeout(Duration.ofMillis(1000));
                configured = configured.requestFactory(factory);
            }
            this.restClient = configured.build();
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

    public boolean isBasicAuthEnabled() {
        return basicAuthEnabled;
    }

    public boolean hasConfigurationError() {
        return configurationError;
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
