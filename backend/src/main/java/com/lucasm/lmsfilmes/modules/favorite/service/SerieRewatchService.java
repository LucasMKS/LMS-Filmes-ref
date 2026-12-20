package com.lucasm.lmsfilmes.modules.favorite.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.lucasm.lmsfilmes.modules.auth.service.AuthService;
import com.lucasm.lmsfilmes.modules.favorite.model.SerieRewatch;
import com.lucasm.lmsfilmes.modules.favorite.model.SerieRewatch.State;
import com.lucasm.lmsfilmes.modules.favorite.model.WatchedEpisode;
import com.lucasm.lmsfilmes.modules.favorite.model.WatchlistStatus;
import com.lucasm.lmsfilmes.modules.favorite.repository.*;
import com.lucasm.lmsfilmes.modules.rating.model.RatingSerie;
import com.lucasm.lmsfilmes.modules.rating.repository.SerieRatingRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.*;

@Service
@RequiredArgsConstructor
public class SerieRewatchService {
    public enum Action { START, CANCEL, COMPLETE }
    public record Command(Action action, UUID id, Integer previousCount) {}
    public record Result(UUID id, State state, int rewatchCount) {}
    private record Episode(Integer season, Integer number, LocalDateTime watchedAt, Double rating) {}
    public static class Conflict extends RuntimeException {}

    private final AuthService auth;
    private final WatchlistSerieRepository watchlist;
    private final SerieRatingRepository ratings;
    private final WatchedEpisodeRepository episodes;
    private final SerieRewatchRepository sessions;
    private final ObjectMapper json;

    @Transactional(readOnly=true)
    public List<SerieRewatchRepository.Summary> history(String email, String serieId) {
        return sessions.findByUserIdAndSerieIdOrderByStartedAtDesc(account(email),serieId);
    }

    @Transactional
    public Result apply(String email, String serieId, Command command) {
        Long userId = account(email);
        var tracked = watchlist.lockForRewatch(userId,serieId);
        if (command.action() == Action.START) {
            if (tracked.isEmpty() || tracked.get().getStatus()==WatchlistStatus.DROPPED) throw new Conflict();
            // Uma resposta perdida não deve iniciar outra revisão, nem zerar a primeira novamente.
            var active = sessions.findByUserIdAndSerieIdAndActiveTrue(userId,serieId);
            if (active.isPresent()) return result(active.get());
            var rating = ratings.findBySerieIdAndUserId(serieId,userId);
            int previous = rating.map(RatingSerie::getRewatchCount)
                    .orElse(Objects.requireNonNullElse(command.previousCount(),0));
            if (previous < 0 || previous == Integer.MAX_VALUE) throw new Conflict();
            var session = new SerieRewatch();
            session.setUserId(userId);
            session.setSerieId(serieId);
            session.setActive(true);
            session.setState(State.ACTIVE);
            session.setPreviousCount(previous);
            session.setStartedAt(LocalDateTime.now());
            var before = progress(userId,serieId);
            session.setPreviousEpisodes(snapshot(before));
            sessions.saveAndFlush(session);
            episodes.deleteAllInBatch(before);
            rating.ifPresent(r -> updateRating(r, previous+1, 0));
            return result(session);
        }
        var session = sessions.findByIdAndUserIdAndSerieId(command.id(),userId,serieId)
                .orElseThrow(Conflict::new);
        State target = command.action()==Action.CANCEL ? State.CANCELLED : State.COMPLETED;
        if (session.getState()==target) return result(session);
        if (session.getState()!=State.ACTIVE) throw new Conflict();

        var during = progress(userId,serieId);
        session.setReviewedEpisodes(snapshot(during));
        session.setWatchedCount(during.size());
        session.setState(target);
        session.setActive(null);
        session.setEndedAt(LocalDateTime.now());

        int count = during.size();
        if (target==State.CANCELLED) {
            var original = restore(session);
            episodes.deleteAllInBatch(during);
            episodes.saveAll(original);
            count = original.size();
        }
        var result = result(session);
        int restoredCount = count;
        ratings.findBySerieIdAndUserId(serieId,userId)
                .ifPresent(r -> updateRating(r,result.rewatchCount(),restoredCount));
        return result;
    }

    private Long account(String email) {
        Long id = auth.getUserIdByIdentifier(email);
        if (id == null) throw new Conflict();
        return id;
    }

    private List<WatchedEpisode> progress(Long userId, String serieId) {
        return episodes.findByUserIdAndSerieIdOrderBySeasonNumberAscEpisodeNumberAsc(userId.toString(), serieId);
    }

    private Result result(SerieRewatch session) {
        int delta = session.getState()==State.CANCELLED ? 0 : 1;
        return new Result(session.getId(),session.getState(),session.getPreviousCount()+delta);
    }

    private void updateRating(RatingSerie rating, int count, int watched) {
        rating.setRewatchCount(count);
        rating.setWatchedEpisodes(watched);
    }

    private String snapshot(List<WatchedEpisode> rows) {
        try {
            return json.writeValueAsString(rows.stream().map(e -> new Episode(
                    e.getSeasonNumber(), e.getEpisodeNumber(), e.getWatchedAt(), e.getRating())).toList());
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Não foi possível preservar o histórico",e);
        }
    }

    private List<WatchedEpisode> restore(SerieRewatch session) {
        try {
            List<Episode> items = json.readValue(session.getPreviousEpisodes(), new TypeReference<>() {});
            return items.stream().map(item -> {
                var row = new WatchedEpisode();
                row.setUserId(session.getUserId().toString());
                row.setSerieId(session.getSerieId());
                row.setSeasonNumber(item.season());
                row.setEpisodeNumber(item.number());
                row.setWatchedAt(item.watchedAt());
                row.setRating(item.rating());
                return row;
            }).toList();
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Não foi possível restaurar o histórico",e);
        }
    }
}
