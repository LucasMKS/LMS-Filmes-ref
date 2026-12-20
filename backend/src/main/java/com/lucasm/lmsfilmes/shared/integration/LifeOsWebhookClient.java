package com.lucasm.lmsfilmes.shared.integration;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.Map;

/** Salva o aviso na mesma transação que alterou a biblioteca. Não faz HTTP. */
@Component
@Transactional
@RequiredArgsConstructor
public class LifeOsWebhookClient {
    private final LifeOsOutboxRepository outbox;
    private final LifeOsTransport transport;
    private final ObjectMapper json;
    private final ApplicationEventPublisher events;

    record Queued() {}

    public void notifyEpisodeWatched(String userId, String serieId, Integer seasonNumber, Integer episodeNumber) {
        notifyEpisodeWatched(userId, serieId, seasonNumber, episodeNumber, null, null);
    }

    public void notifyEpisodeWatched(String userId, String serieId, Integer seasonNumber, Integer episodeNumber,
                                     java.time.LocalDateTime watchedAt, java.util.UUID rewatchId) {
        Map<String, Object> payload = new HashMap<>();
        payload.put("event", "EPISODE_WATCHED");
        if (rewatchId != null) payload.put("rewatchId", rewatchId);
        if (watchedAt != null) payload.put("watchedAt", watchedAt.toString());
        payload.put("userId", userId);
        payload.put("mediaType", "SERIES");
        payload.put("mediaId", serieId);
        payload.put("seasonNumber", seasonNumber);
        payload.put("episodeNumber", episodeNumber);
        enqueue(payload);
    }

    public void notifyEpisodeUnwatched(String userId, String serieId, Integer seasonNumber, Integer episodeNumber) {
        notifyEpisodeUnwatched(userId,serieId,seasonNumber,episodeNumber,null);
    }

    public void notifyEpisodeUnwatched(String userId, String serieId, Integer seasonNumber, Integer episodeNumber,
                                       java.util.UUID rewatchId) {
        Map<String, Object> payload = new HashMap<>();
        payload.put("event", "EPISODE_UNWATCHED");
        if (rewatchId != null) payload.put("rewatchId", rewatchId);
        payload.put("userId", userId);
        payload.put("mediaType", "SERIES");
        payload.put("mediaId", serieId);
        payload.put("seasonNumber", seasonNumber);
        payload.put("episodeNumber", episodeNumber);
        enqueue(payload);
    }

    public void notifyWatchlistChanged(String userId, String mediaType, String mediaId, boolean added) {
        notifyWatchlistChanged(userId,mediaType,mediaId,added,null);
    }

    public void notifyWatchlistChanged(String userId, String mediaType, String mediaId, boolean added, String status) {
        Map<String, Object> payload = new HashMap<>();
        if (added && status != null) payload.put("watchlistStatus", status);
        payload.put("event", added ? "WATCHLIST_ADDED" : "WATCHLIST_REMOVED");
        payload.put("userId", userId);
        payload.put("mediaType", mediaType);
        payload.put("mediaId", mediaId);
        enqueue(payload);
    }

    public void notifyMediaRated(String userId, String mediaType, String mediaId, Double rating, Integer rewatchCount) {
        Map<String, Object> payload = new HashMap<>();
        payload.put("event", "SERIES".equalsIgnoreCase(mediaType) ? "SERIE_RATED" : "MOVIE_RATED");
        payload.put("userId", userId);
        payload.put("mediaType", mediaType);
        payload.put("mediaId", mediaId);
        if (rating != null) payload.put("rating", rating);
        if (rewatchCount != null) payload.put("rewatchCount", rewatchCount);
        enqueue(payload);
    }

    private void enqueue(Map<String, Object> payload) {
        if (!transport.enabled()) return;
        String stream = payload.get("userId") + ":" + payload.get("mediaType") + ":" + payload.get("mediaId");
        try {
            outbox.save(new LifeOsDelivery(stream, json.writeValueAsString(payload)));
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Não foi possível preparar o aviso do LifeOS", e);
        }
        events.publishEvent(new Queued());
    }
}
