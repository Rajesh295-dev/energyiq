package com.energyiq.core.config;

import jakarta.annotation.PostConstruct;
import java.util.List;
import java.util.Locale;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.stereotype.Component;

/**
 * Fails closed at startup if cloud/Railway deployment is detected without strong origin
 * authentication or with unsafe CORS / dev fixture settings. Never logs secret values.
 */
@Component
public class OriginAuthStartupValidator {
    private static final int MIN_SECRET_LENGTH = 32;
    private static final List<String> RAILWAY_ENV_VARS = List.of(
            "RAILWAY_ENVIRONMENT",
            "RAILWAY_ENVIRONMENT_NAME",
            "RAILWAY_SERVICE_NAME",
            "RAILWAY_PROJECT_ID",
            "RAILWAY_PUBLIC_DOMAIN"
    );

    private final OriginAuthProperties properties;
    private final Environment environment;
    private final String corsAllowedOrigins;

    public OriginAuthStartupValidator(
            OriginAuthProperties properties,
            Environment environment,
            @Value("${energyiq.cors.allowed-origins:}") String corsAllowedOrigins
    ) {
        this.properties = properties;
        this.environment = environment;
        this.corsAllowedOrigins = corsAllowedOrigins;
    }

    @PostConstruct
    public void validate() {
        validate(isRailwayEnvironment());
    }

    void validate(boolean railwayDetected) {
        boolean cloudProfile = environment.acceptsProfiles(Profiles.of("cloud"));
        boolean cloudOrRailway = railwayDetected || cloudProfile;

        if (cloudOrRailway && !properties.getOriginAuth().isEnabled()) {
            throw new IllegalStateException(
                    "Fail-closed security guard: energyiq.security.origin-auth.enabled must be true in cloud/Railway deployments."
            );
        }

        if (cloudOrRailway && properties.isEvFixturesEnabled()) {
            throw new IllegalStateException(
                    "Fail-closed security guard: energyiq.security.ev-fixtures-enabled must be false in cloud/Railway deployments."
            );
        }

        if (properties.getOriginAuth().isEnabled()) {
            String secret = properties.getOriginAuth().getSecret();
            if (secret == null || secret.isBlank() || secret.trim().length() < MIN_SECRET_LENGTH) {
                throw new IllegalStateException(
                        "Fail-closed security guard: ORIGIN_AUTH_SECRET must be at least 32 characters when origin auth is enabled."
                );
            }
            String lower = secret.trim().toLowerCase(Locale.ROOT);
            if (lower.contains("change-me") || lower.contains("changeme") || lower.contains("replace-with")) {
                throw new IllegalStateException(
                        "Fail-closed security guard: ORIGIN_AUTH_SECRET must not use a placeholder value."
                );
            }
        }

        if (cloudOrRailway && corsAllowedOrigins != null && !corsAllowedOrigins.isBlank()) {
            String lowerCors = corsAllowedOrigins.toLowerCase(Locale.ROOT);
            if (lowerCors.contains("*")
                    || lowerCors.contains("localhost")
                    || lowerCors.contains("127.0.0.1")
                    || lowerCors.contains("http://")) {
                throw new IllegalStateException(
                        "Fail-closed security guard: CORS_ALLOWED_ORIGINS must use explicit HTTPS origins without wildcards or localhost in cloud/Railway deployments."
                );
            }
        }

        String scrapeToken = properties.getObservabilityScrapeToken();
        if (cloudOrRailway && scrapeToken != null && !scrapeToken.isBlank()) {
            String trimmedToken = scrapeToken.trim();
            if (trimmedToken.length() < MIN_SECRET_LENGTH) {
                throw new IllegalStateException(
                        "Fail-closed security guard: OBSERVABILITY_SCRAPE_TOKEN must be at least 32 characters when configured in cloud/Railway deployments."
                );
            }
            String lowerToken = trimmedToken.toLowerCase(Locale.ROOT);
            if (lowerToken.contains("change-me") || lowerToken.contains("changeme") || lowerToken.contains("replace-with")) {
                throw new IllegalStateException(
                        "Fail-closed security guard: OBSERVABILITY_SCRAPE_TOKEN must not use a placeholder value."
                );
            }
        }
    }

    private boolean isRailwayEnvironment() {
        for (String key : RAILWAY_ENV_VARS) {
            String val = environment.getProperty(key);
            if (val != null && !val.isBlank()) {
                return true;
            }
        }
        return false;
    }
}
