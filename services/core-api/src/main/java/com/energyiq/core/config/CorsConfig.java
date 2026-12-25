package com.energyiq.core.config;

import java.util.Arrays;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
public class CorsConfig implements WebMvcConfigurer {
    private final String[] allowedOrigins;

    public CorsConfig(@Value("${energyiq.cors.allowed-origins:}") String originsCsv) {
        List<String> parsed = Arrays.stream(originsCsv.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty() && !"*".equals(s))
                .toList();
        this.allowedOrigins = parsed.toArray(String[]::new);
    }

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        if (allowedOrigins.length == 0) {
            return;
        }
        registry.addMapping("/api/**")
                .allowedOrigins(allowedOrigins)
                .allowedMethods("GET", "PUT", "POST", "OPTIONS")
                .allowedHeaders("Accept", "Content-Type", "X-Correlation-Id", "X-Session-Id", "X-Session-Token")
                .exposedHeaders("X-Correlation-Id", "X-Session-Id", "X-Session-Token")
                .allowCredentials(false)
                .maxAge(3600);
    }
}
