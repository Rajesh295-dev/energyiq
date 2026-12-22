package com.energyiq.core.config;

import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

@Configuration
public class RestClientConfig {

    @Bean
    public RestClient aiEngineRestClient(
            RestClient.Builder builder,
            @Value("${energyiq.ai-engine.base-url}") String baseUrl,
            @Value("${energyiq.ai-engine.connect-timeout-ms:1000}") long connectTimeoutMs,
            @Value("${energyiq.ai-engine.read-timeout-ms:2000}") long readTimeoutMs
    ) {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofMillis(connectTimeoutMs));
        factory.setReadTimeout(Duration.ofMillis(readTimeoutMs));
        return builder
                .baseUrl(baseUrl)
                .requestFactory(factory)
                .build();
    }
}
