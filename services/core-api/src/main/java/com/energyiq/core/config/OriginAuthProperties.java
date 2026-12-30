package com.energyiq.core.config;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

@Component
@ConfigurationProperties(prefix = "energyiq.security")
public class OriginAuthProperties {
    private final OriginAuth originAuth = new OriginAuth();
    private boolean evFixturesEnabled = true;
    private String observabilityScrapeToken = "";

    public OriginAuth getOriginAuth() {
        return originAuth;
    }

    public boolean isEvFixturesEnabled() {
        return evFixturesEnabled;
    }

    public void setEvFixturesEnabled(boolean evFixturesEnabled) {
        this.evFixturesEnabled = evFixturesEnabled;
    }

    public String getObservabilityScrapeToken() {
        return observabilityScrapeToken;
    }

    public void setObservabilityScrapeToken(String observabilityScrapeToken) {
        this.observabilityScrapeToken = observabilityScrapeToken;
    }

    public boolean matchesSecret(String candidate) {
        String expected = originAuth.getSecret();
        if (expected == null || expected.isBlank() || candidate == null || candidate.isBlank()) {
            return false;
        }
        return MessageDigest.isEqual(
                expected.getBytes(StandardCharsets.UTF_8),
                candidate.getBytes(StandardCharsets.UTF_8)
        );
    }

    public boolean matchesScrapeToken(String candidate) {
        String expected = observabilityScrapeToken;
        if (expected == null || expected.isBlank() || candidate == null || candidate.isBlank()) {
            return false;
        }
        return MessageDigest.isEqual(
                expected.getBytes(StandardCharsets.UTF_8),
                candidate.getBytes(StandardCharsets.UTF_8)
        );
    }

    public static class OriginAuth {
        private boolean enabled = false;
        private String secret = "";
        private String headerName = "X-EnergyIQ-Origin-Auth";

        public boolean isEnabled() {
            return enabled;
        }

        public void setEnabled(boolean enabled) {
            this.enabled = enabled;
        }

        public String getSecret() {
            return secret;
        }

        public void setSecret(String secret) {
            this.secret = secret;
        }

        public String getHeaderName() {
            return headerName;
        }

        public void setHeaderName(String headerName) {
            this.headerName = headerName;
        }
    }
}
