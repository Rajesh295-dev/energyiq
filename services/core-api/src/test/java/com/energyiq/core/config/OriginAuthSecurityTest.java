package com.energyiq.core.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.net.URI;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.MediaType;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.socket.WebSocketHttpHeaders;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.handler.TextWebSocketHandler;

@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
                "energyiq.security.origin-auth.enabled=true",
                "energyiq.security.origin-auth.secret=0123456789abcdef0123456789abcdef0123456789abcdef",
                "energyiq.security.ev-fixtures-enabled=false",
                "energyiq.cors.allowed-origins=https://energyiq.rajeshgautam766.workers.dev"
        }
)
@AutoConfigureMockMvc
@ActiveProfiles("test")
class OriginAuthSecurityTest {

    private static final String VALID_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef";

    @Autowired
    private MockMvc mockMvc;

    @LocalServerPort
    private int port;

    @Test
    void rejectsDirectOriginRequestsWithoutOrWithInvalidSecretAndAllowsValidSecret() throws Exception {
        mockMvc.perform(get("/api/v1/system/status"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

        mockMvc.perform(get("/api/v1/system/status")
                        .header("X-EnergyIQ-Origin-Auth", "wrong-secret"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

        mockMvc.perform(get("/api/v1/system/status")
                        .header("X-EnergyIQ-Origin-Auth", VALID_SECRET))
                .andExpect(status().isOk());
    }

    @Test
    void allowsMinimalHealthProbesWithoutOriginAuthProtectsInfoAndDisablesEvFixtures() throws Exception {
        mockMvc.perform(get("/actuator/health"))
                .andExpect(status().isOk());
        mockMvc.perform(get("/actuator/health/liveness"))
                .andExpect(status().isOk());
        mockMvc.perform(get("/actuator/health/readiness"))
                .andExpect(status().isOk());

        mockMvc.perform(get("/actuator/info"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/api/v1/simulation/ev/fixture")
                        .header("X-EnergyIQ-Origin-Auth", VALID_SECRET)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"fixtureId\":\"full-lifecycle-single\",\"timeScale\":10}"))
                .andExpect(status().isForbidden());
    }

    @Test
    void rejectsUnauthorizedOrWrongOriginWebSocketUpgradeAndAllowsAuthorizedUpgrade() throws Exception {
        StandardWebSocketClient client = new StandardWebSocketClient();
        URI uri = URI.create("ws://127.0.0.1:" + port + "/ws/v1/simulation/campus?sessionId=ws-auth-test-123");

        // Missing secret
        assertThatThrownBy(() -> client.execute(new TextWebSocketHandler(), new WebSocketHttpHeaders(), uri)
                .get(3, TimeUnit.SECONDS))
                .isInstanceOf(Exception.class);

        // Wrong secret
        WebSocketHttpHeaders wrongSecret = new WebSocketHttpHeaders();
        wrongSecret.add("X-EnergyIQ-Origin-Auth", "wrong-secret");
        wrongSecret.add("Origin", "https://energyiq.rajeshgautam766.workers.dev");
        assertThatThrownBy(() -> client.execute(new TextWebSocketHandler(), wrongSecret, uri)
                .get(3, TimeUnit.SECONDS))
                .isInstanceOf(Exception.class);

        // Valid secret but disallowed Origin
        WebSocketHttpHeaders wrongOrigin = new WebSocketHttpHeaders();
        wrongOrigin.add("X-EnergyIQ-Origin-Auth", VALID_SECRET);
        wrongOrigin.add("Origin", "https://evil.example");
        assertThatThrownBy(() -> client.execute(new TextWebSocketHandler(), wrongOrigin, uri)
                .get(3, TimeUnit.SECONDS))
                .isInstanceOf(Exception.class);

        // Valid secret + allowed Origin
        WebSocketHttpHeaders headers = new WebSocketHttpHeaders();
        headers.add("X-EnergyIQ-Origin-Auth", VALID_SECRET);
        headers.add("Origin", "https://energyiq.rajeshgautam766.workers.dev");
        WebSocketSession session = client.execute(new TextWebSocketHandler(), headers, uri)
                .get(5, TimeUnit.SECONDS);
        assertThat(session.isOpen()).isTrue();
        session.close();
    }

    @Test
    void startupValidatorFailsClosedOnRailwayOrCloudProfileForAuthFixturesWeakSecretAndCors() {
        OriginAuthProperties disabled = new OriginAuthProperties();
        disabled.getOriginAuth().setEnabled(false);
        disabled.setEvFixturesEnabled(false);
        OriginAuthStartupValidator railwayValidator = new OriginAuthStartupValidator(
                disabled, new MockEnvironment(), "https://energyiq.rajeshgautam766.workers.dev"
        );
        assertThatThrownBy(() -> railwayValidator.validate(true))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("origin-auth.enabled must be true");

        OriginAuthProperties fixturesEnabled = new OriginAuthProperties();
        fixturesEnabled.getOriginAuth().setEnabled(true);
        fixturesEnabled.getOriginAuth().setSecret(VALID_SECRET);
        fixturesEnabled.setEvFixturesEnabled(true);
        OriginAuthStartupValidator fixtureValidator = new OriginAuthStartupValidator(
                fixturesEnabled, new MockEnvironment(), "https://energyiq.rajeshgautam766.workers.dev"
        );
        assertThatThrownBy(() -> fixtureValidator.validate(true))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("ev-fixtures-enabled must be false");

        OriginAuthProperties weak = new OriginAuthProperties();
        weak.getOriginAuth().setEnabled(true);
        weak.getOriginAuth().setSecret("short");
        weak.setEvFixturesEnabled(false);
        OriginAuthStartupValidator weakValidator = new OriginAuthStartupValidator(
                weak, new MockEnvironment(), "https://energyiq.rajeshgautam766.workers.dev"
        );
        assertThatThrownBy(() -> weakValidator.validate(false))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("at least 32 characters");

        OriginAuthProperties badCorsValidatorProps = new OriginAuthProperties();
        badCorsValidatorProps.getOriginAuth().setEnabled(true);
        badCorsValidatorProps.getOriginAuth().setSecret(VALID_SECRET);
        badCorsValidatorProps.setEvFixturesEnabled(false);
        OriginAuthStartupValidator badCorsValidator = new OriginAuthStartupValidator(
                badCorsValidatorProps, new MockEnvironment(), "http://localhost:5173"
        );
        assertThatThrownBy(() -> badCorsValidator.validate(true))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("CORS_ALLOWED_ORIGINS");

        OriginAuthProperties weakScrapeTokenProps = new OriginAuthProperties();
        weakScrapeTokenProps.getOriginAuth().setEnabled(true);
        weakScrapeTokenProps.getOriginAuth().setSecret(VALID_SECRET);
        weakScrapeTokenProps.setEvFixturesEnabled(false);
        weakScrapeTokenProps.setObservabilityScrapeToken("too-short-token");
        OriginAuthStartupValidator weakScrapeTokenValidator = new OriginAuthStartupValidator(
                weakScrapeTokenProps, new MockEnvironment(), "https://energyiq.rajeshgautam766.workers.dev"
        );
        assertThatThrownBy(() -> weakScrapeTokenValidator.validate(true))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("OBSERVABILITY_SCRAPE_TOKEN must be at least 32 characters");

        OriginAuthProperties placeholderScrapeTokenProps = new OriginAuthProperties();
        placeholderScrapeTokenProps.getOriginAuth().setEnabled(true);
        placeholderScrapeTokenProps.getOriginAuth().setSecret(VALID_SECRET);
        placeholderScrapeTokenProps.setEvFixturesEnabled(false);
        placeholderScrapeTokenProps.setObservabilityScrapeToken("change-me-0123456789abcdef0123456789abcdef");
        OriginAuthStartupValidator placeholderScrapeTokenValidator = new OriginAuthStartupValidator(
                placeholderScrapeTokenProps, new MockEnvironment(), "https://energyiq.rajeshgautam766.workers.dev"
        );
        assertThatThrownBy(() -> placeholderScrapeTokenValidator.validate(true))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("must not use a placeholder value");
    }
}
