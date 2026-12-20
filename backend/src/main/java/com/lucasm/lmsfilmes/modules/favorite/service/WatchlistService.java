package com.lucasm.lmsfilmes.modules.favorite.service;

import com.lucasm.lmsfilmes.core.exception.ResourceNotFoundException;
import com.lucasm.lmsfilmes.modules.auth.service.AuthService;
import com.lucasm.lmsfilmes.modules.favorite.dto.WatchlistStatusResponse;
import com.lucasm.lmsfilmes.modules.favorite.model.WatchlistMovie;
import com.lucasm.lmsfilmes.modules.favorite.model.WatchlistSerie;
import com.lucasm.lmsfilmes.modules.favorite.model.WatchlistStatus;
import com.lucasm.lmsfilmes.modules.favorite.repository.WatchlistMovieRepository;
import com.lucasm.lmsfilmes.modules.favorite.repository.WatchlistSerieRepository;
import com.lucasm.lmsfilmes.shared.event.CatalogSyncEvent;
import com.lucasm.lmsfilmes.shared.integration.LifeOsWebhookClient;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

@Slf4j
@Service
@RequiredArgsConstructor
public class WatchlistService {

    private final WatchlistMovieRepository watchlistMovieRepository;
    private final WatchlistSerieRepository watchlistSerieRepository;
    private final com.lucasm.lmsfilmes.modules.rating.repository.SerieRatingRepository ratings;
    private final AuthService authService;
    private final ApplicationEventPublisher eventPublisher;
    private final LifeOsWebhookClient lifeOsWebhookClient;

    // --- FILMES ---

    @Transactional
    public WatchlistStatusResponse toggleMovieWatchlist(String movieId, WatchlistStatus status, String email) {
        Long userId = authService.getUserIdByIdentifier(email);
        if (userId == null) throw new ResourceNotFoundException("Usuário não encontrado: " + email);

        WatchlistStatus finalStatus = status != null ? status : WatchlistStatus.PLAN_TO_WATCH;
        Optional<WatchlistMovie> opt = watchlistMovieRepository.findByUserIdAndMovieId(userId, movieId);

        if (opt.isPresent()) {
            watchlistMovieRepository.delete(opt.get());
            lifeOsWebhookClient.notifyWatchlistChanged(String.valueOf(userId), "MOVIE", movieId, false);
            return new WatchlistStatusResponse(false, null);
        } else {
            WatchlistMovie wm = new WatchlistMovie();
            wm.setUserId(userId);
            wm.setMovieId(movieId);
            wm.setStatus(finalStatus);
            watchlistMovieRepository.save(wm);

            eventPublisher.publishEvent(new CatalogSyncEvent(movieId, null, null, false));
            lifeOsWebhookClient.notifyWatchlistChanged(String.valueOf(userId), "MOVIE", movieId, true);
            return new WatchlistStatusResponse(true, finalStatus);
        }
    }

    @Transactional
    public WatchlistStatusResponse updateMovieStatus(String movieId, WatchlistStatus status, String email) {
        Long userId = authService.getUserIdByIdentifier(email);
        if (userId == null) throw new ResourceNotFoundException("Usuário não encontrado: " + email);

        WatchlistMovie wm = watchlistMovieRepository.findByUserIdAndMovieId(userId, movieId)
                .orElseGet(() -> {
                    WatchlistMovie newWm = new WatchlistMovie();
                    newWm.setUserId(userId);
                    newWm.setMovieId(movieId);
                    return newWm;
                });

        wm.setStatus(status);
        watchlistMovieRepository.save(wm);
        eventPublisher.publishEvent(new CatalogSyncEvent(movieId, null, null, false));
        lifeOsWebhookClient.notifyWatchlistChanged(String.valueOf(userId), "MOVIE", movieId, true);
        return new WatchlistStatusResponse(true, status);
    }

    public WatchlistStatusResponse getMovieWatchlistStatus(String movieId, String email) {
        Long userId = authService.getUserIdByIdentifier(email);
        if (userId == null) return new WatchlistStatusResponse(false, null);

        return watchlistMovieRepository.findByUserIdAndMovieId(userId, movieId)
                .map(wm -> new WatchlistStatusResponse(true, wm.getStatus()))
                .orElse(new WatchlistStatusResponse(false, null));
    }

    public Map<String, WatchlistStatusResponse> getMovieWatchlistStatuses(List<String> movieIds, String email) {
        if (movieIds == null || movieIds.isEmpty()) return Map.of();
        Long userId = authService.getUserIdByIdentifier(email);
        if (userId == null) return Map.of();

        List<WatchlistMovie> list = watchlistMovieRepository.findByUserIdAndMovieIdIn(userId, movieIds);
        Map<String, WatchlistStatusResponse> map = new HashMap<>();
        for (String id : movieIds) {
            map.put(id, new WatchlistStatusResponse(false, null));
        }
        for (WatchlistMovie wm : list) {
            map.put(wm.getMovieId(), new WatchlistStatusResponse(true, wm.getStatus()));
        }
        return map;
    }

    public List<WatchlistMovie> getUserWatchlistMovies(String email) {
        Long userId = authService.getUserIdByIdentifier(email);
        if (userId == null) return List.of();
        return watchlistMovieRepository.findByUserIdOrderByAddedAtDesc(userId);
    }

    // --- SÉRIES ---

    @Transactional
    public WatchlistStatusResponse toggleSerieWatchlist(String serieId, WatchlistStatus status, String email) {
        Long userId = authService.getUserIdByIdentifier(email);
        if (userId == null) throw new ResourceNotFoundException("Usuário não encontrado: " + email);

        Optional<WatchlistSerie> current = watchlistSerieRepository.findByUserIdAndSerieId(userId, serieId);
        if (current.isPresent() && current.get().getStatus() != WatchlistStatus.DROPPED) {
            removeOrStopTracking(current.get());
            return new WatchlistStatusResponse(false, null);
        }
        return updateSerieStatus(serieId, status == null ? WatchlistStatus.PLAN_TO_WATCH : status, email);
    }

    @Transactional
    public WatchlistStatusResponse updateSerieStatus(String serieId, WatchlistStatus status, String email) {
        Long userId = authService.getUserIdByIdentifier(email);
        if (userId == null) throw new ResourceNotFoundException("Usuário não encontrado: " + email);

        WatchlistSerie ws = watchlistSerieRepository.findByUserIdAndSerieId(userId, serieId)
                .orElseGet(() -> {
                    WatchlistSerie newWs = new WatchlistSerie();
                    newWs.setUserId(userId);
                    newWs.setSerieId(serieId);
                    return newWs;
                });

        // Reassistir e adiar no LifeOS não recolocam uma série avaliada na fila do LMS.
        if (status != WatchlistStatus.DROPPED && status != WatchlistStatus.COMPLETED
                && ratings.findBySerieIdAndUserId(serieId, userId).filter(r -> r.getRating() != null).isPresent()) {
            status = WatchlistStatus.COMPLETED;
        }
        ws.setStatus(status);
        watchlistSerieRepository.save(ws);
        eventPublisher.publishEvent(new CatalogSyncEvent(serieId, null, null, true));
        boolean followed = status != WatchlistStatus.DROPPED;
        lifeOsWebhookClient.notifyWatchlistChanged(String.valueOf(userId), "SERIES", serieId, followed, status.name());
        return new WatchlistStatusResponse(followed, followed ? status : null);
    }

    public WatchlistStatusResponse getSerieWatchlistStatus(String serieId, String email) {
        Long userId = authService.getUserIdByIdentifier(email);
        if (userId == null) return new WatchlistStatusResponse(false, null);

        return watchlistSerieRepository.findByUserIdAndSerieId(userId, serieId)
                .filter(ws -> ws.getStatus() != WatchlistStatus.DROPPED)
                .map(ws -> new WatchlistStatusResponse(true, ws.getStatus()))
                .orElse(new WatchlistStatusResponse(false, null));
    }

    public Map<String, WatchlistStatusResponse> getSerieWatchlistStatuses(List<String> serieIds, String email) {
        if (serieIds == null || serieIds.isEmpty()) return Map.of();
        Long userId = authService.getUserIdByIdentifier(email);
        if (userId == null) return Map.of();

        List<WatchlistSerie> list = watchlistSerieRepository.findByUserIdAndSerieIdIn(userId, serieIds);
        Map<String, WatchlistStatusResponse> map = new HashMap<>();
        for (String id : serieIds) {
            map.put(id, new WatchlistStatusResponse(false, null));
        }
        for (WatchlistSerie ws : list) {
            if (ws.getStatus() == WatchlistStatus.DROPPED) continue;
            map.put(ws.getSerieId(), new WatchlistStatusResponse(true, ws.getStatus()));
        }
        return map;
    }

    public List<WatchlistSerie> getUserWatchlistSeries(String email) {
        Long userId = authService.getUserIdByIdentifier(email);
        if (userId == null) return List.of();
        return watchlistSerieRepository.findByUserIdOrderByAddedAtDesc(userId).stream()
                .filter(item -> item.getStatus() != WatchlistStatus.DROPPED).toList();
    }

    @Transactional
    public void removeMovieFromWatchlist(String movieId, String email) {
        Long userId = authService.getUserIdByIdentifier(email);
        if (userId != null) {
            watchlistMovieRepository.findByUserIdAndMovieId(userId, movieId)
                    .ifPresent(wm -> {
                        watchlistMovieRepository.delete(wm);
                        lifeOsWebhookClient.notifyWatchlistChanged(String.valueOf(userId), "MOVIE", movieId, false);
                    });
        }
    }

    @Transactional
    public void removeSerieFromWatchlist(String serieId, String email) {
        Long userId = authService.getUserIdByIdentifier(email);
        if (userId != null) {
            watchlistSerieRepository.findByUserIdAndSerieId(userId, serieId)
                    .ifPresent(this::removeOrStopTracking);
        }
    }

    private void removeOrStopTracking(WatchlistSerie item) {
        if (item.getStatus() == WatchlistStatus.DROPPED) return;
        if (item.getStatus() == WatchlistStatus.COMPLETED) {
            // Uma nota antiga não deve parecer um vínculo perdido na próxima reconciliação.
            item.setStatus(WatchlistStatus.DROPPED);
            watchlistSerieRepository.save(item);
        } else {
            watchlistSerieRepository.delete(item);
        }
        lifeOsWebhookClient.notifyWatchlistChanged(item.getUserId().toString(), "SERIES", item.getSerieId(), false);
    }

    public static WatchlistStatus parseStatus(Object status) {
        if (status == null) return WatchlistStatus.PLAN_TO_WATCH;
        if (status instanceof WatchlistStatus ws) return ws;
        String s = status.toString().trim().toUpperCase();
        if ("PLANNING".equals(s)) return WatchlistStatus.PLAN_TO_WATCH;
        try {
            return WatchlistStatus.valueOf(s);
        } catch (Exception e) {
            return WatchlistStatus.PLAN_TO_WATCH;
        }
    }
}
