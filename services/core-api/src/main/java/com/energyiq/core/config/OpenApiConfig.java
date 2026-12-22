package com.energyiq.core.config;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class OpenApiConfig {
    @Bean
    public OpenAPI energyIqOpenApi() {
        return new OpenAPI().info(new Info()
                .title("EnergyIQ Core API")
                .version("1.0.0")
                .description("Public REST API for fictional Gautam University Energy Digital Twin (SIMULATED data)."));
    }
}
