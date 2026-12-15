package com.lucasm.lmsfilmes.modules.favorite.service;

import com.lucasm.lmsfilmes.core.exception.ResourceNotFoundException;
import com.lucasm.lmsfilmes.modules.auth.service.AuthService;
import com.lucasm.lmsfilmes.modules.catalog.dto.SeriesDTO;
import com.lucasm.lmsfilmes.modules.catalog.service.SerieService;
import com.lucasm.lmsfilmes.modules.favorite.dto.WatchedEpisodeRequestDTO;
import com.lucasm.lmsfilmes.modules.favorite.model.WatchedEpisode;
import com.lucasm.lmsfilmes.modules.favorite.repository.WatchedEpisodeRepository;
import com.lucasm.lmsfilmes.shared.event.CatalogSyncEvent;
import com.lucasm.lmsfilmes.shared.event.SerieProgressEvent;
import com.lucasm.lmsfilmes.shared.event.SerieRewatchEvent;
import com.lucasm.lmsfilmes.shared.integration.LifeOsWebhookClient;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class WatchedEpisodeService {

    private final WatchedEpisodeRepository watchedEpisodeRepository;
    private final AuthService authService;
    private final SerieService serieService;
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

        // Atualiza progresso da série em memória
        syncSerieProgress(userKey, email, dto.getSerieId());

        if (!"lifeos".equalsIgnoreCase(syncSource)) {
            lifeOsWebhookClient.notifyEpisodeWatched(userKey, dto.getSerieId(), dto.getSeasonNumber(), dto.getEpisodeNumber());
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
            syncSerieProgress(userKey, email, serieId);
        }

        if (!"lifeos".equalsIgnoreCase(syncSource)) {
            for (WatchedEpisode we : saved) {
                lifeOsWebhookClient.notifyEpisodeWatched(userKey, we.getSerieId(), we.getSeasonNumber(), we.getEpisodeNumber());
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
        watchedEpisodeRepository.deleteByUserIdAndSerieIdAndSeasonNumberAndEpisodeNumber(
                userKey, dto.getSerieId(), dto.getSeasonNumber(), dto.getEpisodeNumber()
        );

        syncSerieProgress(userKey, email, dto.getSerieId());

        if (!"lifeos".equalsIgnoreCase(syncSource)) {
            lifeOsWebhookClient.notifyEpisodeUnwatched(userKey, dto.getSerieId(), dto.getSeasonNumber(), dto.getEpisodeNumber());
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
        watchedEpisodeRepository.deleteByUserIdAndSerieId(userKey, serieId);

        // Dispara evento de rewatch em memória
        eventPublisher.publishEvent(new SerieRewatchEvent(serieId, email));
        syncSerieProgress(userKey, email, serieId);
    }

    private void syncSerieProgress(String userKey, String email, String serieId) {
        try {
            long watchedCount = watchedEpisodeRepository.countByUserIdAndSerieId(userKey, serieId);
            int totalEpisodes = 10;
            try {
                SeriesDTO details = serieService.getSeriesDetails(serieId, false);
                if (details != null && details.number_of_episodes() > 0) {
                    totalEpisodes = details.number_of_episodes();
                }
            } catch (Exception ignored) {}

            eventPublisher.publishEvent(new SerieProgressEvent(
                    serieId,
                    email,
                    (int) watchedCount,
                    totalEpisodes
            ));
        } catch (Exception e) {
            log.warn("Erro ao calcular progresso de episódios da série {}: {}", serieId, e.getMessage());
        }
    }
}
