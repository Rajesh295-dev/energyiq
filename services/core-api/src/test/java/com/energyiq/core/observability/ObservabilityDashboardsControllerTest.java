package com.energyiq.core.observability;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServerError;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.energyiq.core.observability.ObservabilityDashboardsController.ObservabilityDashboardsResponse;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class ObservabilityDashboardsControllerTest {

    @Test
    void returnsStaticPublicDashboardsSafelyWhenGrafanaOverlayNotConfigured() {
        ObservabilityDashboardsController controller =
                new ObservabilityDashboardsController(false, null, "http://127.0.0.1:3001/");

        ObservabilityDashboardsResponse res = controller.listPublicDashboards();
        assertThat(res.grafanaConfigured()).isFalse();
        assertThat(res.grafanaReachable()).isFalse();
        assertThat(res.publicBaseUrl()).isEqualTo("http://127.0.0.1:3001");
        assertThat(res.theme()).isEqualTo("dark");
        assertThat(res.publicDashboards()).hasSize(4);
        assertThat(res.publicDashboards())
                .allMatch(d -> d.publicPath().matches("^/public-dashboards/[0-9a-f]{32}\\?kiosk&theme=dark$"));
        assertThat(res.publicDashboards())
                .anyMatch(d -> d.id().equals("ai-observability")
                        && d.publicPath().equals("/public-dashboards/e1900004000040008000000000000004?kiosk&theme=dark"));
    }

    @Test
    void reportsReachableTrueWhenGrafanaHealthOkAndFalseOnError() {
        RestClient.Builder builder = RestClient.builder().baseUrl("http://grafana:3000");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        ObservabilityDashboardsController controller =
                new ObservabilityDashboardsController(true, builder.build(), "http://127.0.0.1:3001");

        server.expect(requestTo("http://grafana:3000/api/health"))
                .andRespond(withSuccess("{\"database\":\"ok\"}", MediaType.APPLICATION_JSON));
        assertThat(controller.listPublicDashboards().grafanaReachable()).isTrue();
        server.verify();

        server.reset();
        server.expect(requestTo("http://grafana:3000/api/health"))
                .andRespond(withServerError());
        assertThat(controller.listPublicDashboards().grafanaReachable()).isFalse();
        server.verify();
    }
}
