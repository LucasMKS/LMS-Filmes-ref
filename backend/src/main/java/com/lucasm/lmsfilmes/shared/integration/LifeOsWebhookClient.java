package com.lucasm.lmsfilmes.shared.integration;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.util.HashMap;
import java.util.Map;

/**
 * Cliente assíncrono para notificar o LifeOS sobre alterações feitas no LMS Filmes
 * (episódios assistidos/desmarcados, watchlist e avaliações/rewatch).
 *
 * Falhas de rede ou indisponibilidade do LifeOS nunca afetam a operação principal do LMS Filmes.
 */
@Slf4j
@Component
public class LifeOsWebhookClient {

    private final RestClient restClient;
    private final String internalSyncKey;
    private final boolean enabled;

    public LifeOsWebhookClient(
            @Value("${app.lifeos-url:http://lifeos-backend:8080}") String lifeOsBaseUrl,
            @Value("${app.internal-sync-key:${jwt.auth.secret:}}") String internalSyncKey,
            @Value("${app.lifeos-webhook-enabled:true}") boolean enabled) {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(3000);
        factory.setReadTimeout(4000);

        this.restClient = RestClient.builder()
                .baseUrl(lifeOsBaseUrl)
                .requestFactory(factory)
                .build();
        this.internalSyncKey = internalSyncKey;
        this.enabled = enabled && lifeOsBaseUrl != null && !lifeOsBaseUrl.isBlank();
    }

    @Async
    public void notifyEpisodeWatched(String userId, String serieId, Integer seasonNumber, Integer episodeNumber) {
        Map<String, Object> payload = new HashMap<>();
        payload.put("event", "EPISODE_WATCHED");
        payload.put("userId", userId);
        payload.put("mediaType", "SERIES");
        payload.put("mediaId", serieId);
        payload.put("seasonNumber", seasonNumber);
        payload.put("episodeNumber", episodeNumber);
        send(payload);
    }

    @Async
    public void notifyEpisodeUnwatched(String userId, String serieId, Integer seasonNumber, Integer episodeNumber) {
        Map<String, Object> payload = new HashMap<>();
        payload.put("event", "EPISODE_UNWATCHED");
        payload.put("userId", userId);
        payload.put("mediaType", "SERIES");
        payload.put("mediaId", serieId);
        payload.put("seasonNumber", seasonNumber);
        payload.put("episodeNumber", episodeNumber);
        send(payload);
    }

    @Async
    public void notifyWatchlistChanged(String userId, String mediaType, String mediaId, boolean added) {
        Map<String, Object> payload = new HashMap<>();
        payload.put("event", added ? "WATCHLIST_ADDED" : "WATCHLIST_REMOVED");
        payload.put("userId", userId);
        payload.put("mediaType", mediaType);
        payload.put("mediaId", mediaId);
        send(payload);
    }

    @Async
    public void notifyMediaRated(String userId, String mediaType, String mediaId, Double rating, Integer rewatchCount) {
        Map<String, Object> payload = new HashMap<>();
        payload.put("event", "SERIES".equalsIgnoreCase(mediaType) ? "SERIE_RATED" : "MOVIE_RATED");
        payload.put("userId", userId);
        payload.put("mediaType", mediaType);
        payload.put("mediaId", mediaId);
        if (rating != null) payload.put("rating", rating);
        if (rewatchCount != null) payload.put("rewatchCount", rewatchCount);
        send(payload);
    }

    private void send(Map<String, Object> payload) {
        if (!enabled || internalSyncKey == null || internalSyncKey.isBlank()) {
            return;
        }
        try {
            restClient.post()
                    .uri("/api/v1/media/internal/webhook")
                    .header("X-Internal-Key", internalSyncKey)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(payload)
                    .retrieve()
                    .toBodilessEntity();
            log.debug("Webhook enviado ao LifeOS: event={}, mediaId={}", payload.get("event"), payload.get("mediaId"));
        } catch (Exception e) {
            log.warn("Não foi possível notificar o LifeOS (event={}, mediaId={}): {}",
                    payload.get("event"), payload.get("mediaId"), e.getMessage());
        }
    }
}
