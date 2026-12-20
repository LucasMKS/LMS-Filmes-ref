package com.lucasm.lmsfilmes.modules.favorite.service;

import com.lucasm.lmsfilmes.core.exception.ResourceNotFoundException;
import com.lucasm.lmsfilmes.modules.auth.service.AuthService;
import com.lucasm.lmsfilmes.modules.favorite.repository.WatchlistSerieRepository;
import com.lucasm.lmsfilmes.modules.rating.repository.SerieRatingRepository;
import com.lucasm.lmsfilmes.modules.favorite.dto.WatchedEpisodeRequestDTO;
import com.lucasm.lmsfilmes.modules.favorite.model.WatchedEpisode;
import com.lucasm.lmsfilmes.modules.favorite.repository.WatchedEpisodeRepository;
import com.lucasm.lmsfilmes.modules.favorite.repository.SerieRewatchRepository;
import com.lucasm.lmsfilmes.shared.event.CatalogSyncEvent;
import com.lucasm.lmsfilmes.shared.event.SerieProgressEvent;
import com.lucasm.lmsfilmes.shared.event.SerieRewatchEvent;
import com.lucasm.lmsfilmes.shared.integration.LifeOsWebhookClient;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class WatchedEpisodeService {

    private final WatchedEpisodeRepository watchedEpisodeRepository;
    private final SerieRewatchRepository rewatchRepository;
    private final AuthService authService;
    private final WatchlistSerieRepository watchlist;
    private final SerieRatingRepository ratings;
    private final ApplicationEventPublisher eventPublisher;
    private final LifeOsWebhookClient lifeOsWebhookClient;

    @Transactional
    public WatchedEpisode markAsWatched(WatchedEpisodeRequestDTO dto, String email) {
        return markAsWatched(dto, email, null);
    }

    @Transactional
    public WatchedEpisode markAsWatched(WatchedEpisodeRequestDTO dto, String email, String syncSource) {
        Long userId = authService.getUserIdByIdentifier(email);
        if (userId == null) throw new ResourceNotFoundException("Usuário não encontrado: " + email);

        String userKey = String.valueOf(userId);

        watchlist.lockForRewatch(userId, dto.getSerieId());
        WatchedEpisode episode = watchedEpisodeRepository
                .findByUserIdAndSerieIdAndSeasonNumberAndEpisodeNumber(userKey, dto.getSerieId(), dto.getSeasonNumber(), dto.getEpisodeNumber())
                .orElseGet(() -> {
                    WatchedEpisode we = new WatchedEpisode();
                    we.setUserId(userKey);
                    we.setSerieId(dto.getSerieId());
                    we.setSeasonNumber(dto.getSeasonNumber());
                    we.setEpisodeNumber(dto.getEpisodeNumber());
                    return we;
                });

        WatchedEpisode saved = watchedEpisodeRepository.save(episode);

        // Notifica catálogo em memória se necessário
        eventPublisher.publishEvent(new CatalogSyncEvent(dto.getSerieId(), null, null, true));

        // Atualiza progresso da série na mesma transação
        syncSerieProgress(userId, dto.getSerieId());

        if (!"lifeos".equalsIgnoreCase(syncSource)) {
            lifeOsWebhookClient.notifyEpisodeWatched(userKey, dto.getSerieId(), dto.getSeasonNumber(), dto.getEpisodeNumber(),
                    saved.getWatchedAt(), activeReviews(userId,List.of(dto.getSerieId())).get(dto.getSerieId()));
        }

        return saved;
    }

    @Transactional
    public List<WatchedEpisode> markBatchAsWatched(List<WatchedEpisodeRequestDTO> dtos, String email, String syncSource) {
        if (dtos == null || dtos.isEmpty()) return List.of();
        Long userId = authService.getUserIdByIdentifier(email);
        if (userId == null) throw new ResourceNotFoundException("Usuário não encontrado: " + email);

        String userKey = String.valueOf(userId);
        Set<String> affectedSeries = new HashSet<>();
        List<WatchedEpisode> toSave = new ArrayList<>();

        // Agrupa por serieId para evitar N queries individuais
        Set<String> serieIds = dtos.stream()
                .map(WatchedEpisodeRequestDTO::getSerieId)
                .filter(id -> id != null && !id.isBlank())
                .collect(Collectors.toSet());

        // A mesma ordem de bloqueio vale para lotes simultâneos e para início/cancelamento.
        if (!serieIds.isEmpty()) watchlist.lockForEpisodeBatch(userId, serieIds);
        for (String serieId : serieIds) {
            List<WatchedEpisode> existing = watchedEpisodeRepository
                    .findByUserIdAndSerieIdOrderBySeasonNumberAscEpisodeNumberAsc(userKey, serieId);
            Set<String> existingKeys = existing.stream()
                    .map(e -> e.getSeasonNumber() + "-" + e.getEpisodeNumber())
                    .collect(Collectors.toSet());

            for (WatchedEpisodeRequestDTO dto : dtos) {
                if (!serieId.equals(dto.getSerieId()) || dto.getSeasonNumber() == null || dto.getEpisodeNumber() == null) {
                    continue;
                }
                String key = dto.getSeasonNumber() + "-" + dto.getEpisodeNumber();
                if (existingKeys.add(key)) {
                    WatchedEpisode we = new WatchedEpisode();
                    we.setUserId(userKey);
                    we.setSerieId(serieId);
                    we.setSeasonNumber(dto.getSeasonNumber());
                    we.setEpisodeNumber(dto.getEpisodeNumber());
                    toSave.add(we);
                    affectedSeries.add(serieId);
                }
            }
        }

        List<WatchedEpisode> saved = toSave.isEmpty() ? List.of() : watchedEpisodeRepository.saveAll(toSave);

        for (String serieId : affectedSeries) {
            eventPublisher.publishEvent(new CatalogSyncEvent(serieId, null, null, true));
            syncSerieProgress(userId, serieId);
        }

        if (!"lifeos".equalsIgnoreCase(syncSource)) {
            var active = activeReviews(userId, affectedSeries);
            for (WatchedEpisode we : saved) {
                lifeOsWebhookClient.notifyEpisodeWatched(userKey, we.getSerieId(), we.getSeasonNumber(), we.getEpisodeNumber(),
                        we.getWatchedAt(), active.get(we.getSerieId()));
            }
        }

        return saved;
    }

    @Transactional
    public void unmarkAsWatched(WatchedEpisodeRequestDTO dto, String email) {
        unmarkAsWatched(dto, email, null);
    }

    @Transactional
    public void unmarkAsWatched(WatchedEpisodeRequestDTO dto, String email, String syncSource) {
        Long userId = authService.getUserIdByIdentifier(email);
        if (userId == null) return;

        String userKey = String.valueOf(userId);
        watchlist.lockForRewatch(userId, dto.getSerieId());
        watchedEpisodeRepository.deleteByUserIdAndSerieIdAndSeasonNumberAndEpisodeNumber(
                userKey, dto.getSerieId(), dto.getSeasonNumber(), dto.getEpisodeNumber()
        );

        syncSerieProgress(userId, dto.getSerieId());

        if (!"lifeos".equalsIgnoreCase(syncSource)) {
            lifeOsWebhookClient.notifyEpisodeUnwatched(userKey, dto.getSerieId(), dto.getSeasonNumber(), dto.getEpisodeNumber(),
                    activeReviews(userId,List.of(dto.getSerieId())).get(dto.getSerieId()));
        }
    }

    public record Progress(int seasonNumber, int episodeNumber, java.time.LocalDateTime watchedAt) {}

    @Transactional(readOnly = true)
    public java.util.Map<String, List<Progress>> getProgress(List<String> ids, String email) {
        Long userId = authService.getUserIdByIdentifier(email);
        if (userId == null) throw new org.springframework.security.access.AccessDeniedException("Usuário desconhecido");
        java.util.Map<String, List<Progress>> result = new java.util.LinkedHashMap<>();
        for (String id : ids) result.put(id, new java.util.ArrayList<>());
        for (WatchedEpisode ep : watchedEpisodeRepository.findByUserIdAndSerieIdIn(userId.toString(), ids)) {
            result.get(ep.getSerieId()).add(new Progress(ep.getSeasonNumber(), ep.getEpisodeNumber(), ep.getWatchedAt()));
        }
        return result;
    }

    public List<WatchedEpisode> getWatchedEpisodes(String serieId, String email) {
        Long userId = authService.getUserIdByIdentifier(email);
        if (userId == null) return List.of();

        return watchedEpisodeRepository.findByUserIdAndSerieIdOrderBySeasonNumberAscEpisodeNumberAsc(
                String.valueOf(userId), serieId
        );
    }

    @Transactional
    public void clearEpisodesForRewatch(String serieId, String email) {
        Long userId = authService.getUserIdByIdentifier(email);
        if (userId == null) return;

        String userKey = String.valueOf(userId);
        watchlist.lockForRewatch(userId, serieId);
        if (rewatchRepository.findByUserIdAndSerieIdAndActiveTrue(userId, serieId).isPresent()) {
            throw new org.springframework.web.server.ResponseStatusException(
                    org.springframework.http.HttpStatus.CONFLICT, "Já existe uma revisão ativa");
        }
        watchedEpisodeRepository.deleteByUserIdAndSerieId(userKey, serieId);

        // Dispara evento de rewatch em memória
        eventPublisher.publishEvent(new SerieRewatchEvent(serieId, email));
        syncSerieProgress(userId, serieId);
    }

    private java.util.Map<String,java.util.UUID> activeReviews(Long userId, java.util.Collection<String> ids) {
        if (ids.isEmpty()) return java.util.Map.of();
        return rewatchRepository.findByUserIdAndSerieIdInAndActiveTrue(userId,ids).stream()
                .collect(Collectors.toMap(SerieRewatchRepository.ActiveReview::getSerieId,
                        SerieRewatchRepository.ActiveReview::getId));
    }

    private void syncSerieProgress(Long userId, String serieId) {
        int watched = Math.toIntExact(watchedEpisodeRepository.countByUserIdAndSerieId(userId.toString(), serieId));
        if (ratings.updateWatchedCount(userId, serieId, watched) > 0) {
            eventPublisher.publishEvent(new SerieProgressEvent(serieId, userId));
        }
    }
}
