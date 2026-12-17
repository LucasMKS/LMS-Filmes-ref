package com.lucasm.lmsfilmes.shared.integration;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

@Slf4j
@Component
class LifeOsTransport {
    private final RestClient client;
    private final String key;
    private final boolean enabled;

    LifeOsTransport(@Value("${app.lifeos-url:http://lifeos-backend:8080}") String url,
                    @Value("${app.internal-sync-key:${jwt.auth.secret:}}") String key,
                    @Value("${app.lifeos-webhook-enabled:true}") boolean configured) {
        this.enabled = configured && !url.isBlank() && !key.isBlank();
        this.key = key;
        if (configured && !enabled) log.warn("Integração com LifeOS pausada por configuração incompleta");
        var factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(3000);
        factory.setReadTimeout(4000);
        this.client = RestClient.builder().baseUrl(url).requestFactory(factory).build();
    }

    boolean enabled() {
        return enabled;
    }

    int send(LifeOsDelivery delivery) {
        return client.post()
                .uri("/api/v1/media/internal/webhook")
                .header("X-Internal-Key", key)
                .header("X-LMS-Event-Id", delivery.getEventId().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .body(delivery.getPayload())
                .exchange((request, response) -> response.getStatusCode().value());
    }
}
