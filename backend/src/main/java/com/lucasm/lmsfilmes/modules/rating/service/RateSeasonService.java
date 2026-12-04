package com.lucasm.lmsfilmes.modules.rating.service;

import com.lucasm.lmsfilmes.core.exception.MovieServiceException;
import com.lucasm.lmsfilmes.modules.auth.service.AuthService;
import com.lucasm.lmsfilmes.modules.rating.dto.SeasonRatingRequestDTO;
import com.lucasm.lmsfilmes.modules.rating.model.RatingSeason;
import com.lucasm.lmsfilmes.modules.rating.repository.SeasonRatingRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Slf4j
@Service
@RequiredArgsConstructor
public class RateSeasonService {

    private final SeasonRatingRepository seasonRatingRepository;
    private final AuthService authService;

    @Transactional
    public RatingSeason rateSeason(SeasonRatingRequestDTO request, String email) {
        Long userId = authService.getUserIdByIdentifier(email);
        if (userId == null) {
            throw new MovieServiceException("Usuário não encontrado: " + email);
        }

        RatingSeason season = seasonRatingRepository
                .findByUserIdAndSerieIdAndSeasonNumber(userId, request.getSerieId(), request.getSeasonNumber())
                .orElseGet(() -> {
                    RatingSeason rs = new RatingSeason();
                    rs.setUserId(userId);
                    rs.setSerieId(request.getSerieId());
                    rs.setSeasonNumber(request.getSeasonNumber());
                    return rs;
                });

        season.setRating(request.getRating());
        season.setComment(request.getComment() != null && !request.getComment().isBlank()
                ? request.getComment().trim()
                : null);

        RatingSeason saved = seasonRatingRepository.save(season);
        log.info("Temporada {} da série {} avaliada com nota {} (userId={})",
                request.getSeasonNumber(), request.getSerieId(), request.getRating(), userId);
        return saved;
    }

    public List<RatingSeason> getSeasonRatings(String serieId, String email) {
        Long userId = authService.getUserIdByIdentifier(email);
        if (userId == null) return List.of();
        return seasonRatingRepository.findByUserIdAndSerieIdOrderBySeasonNumberAsc(userId, serieId);
    }

    public RatingSeason getSeasonRating(String serieId, int seasonNumber, String email) {
        Long userId = authService.getUserIdByIdentifier(email);
        if (userId == null) return null;
        return seasonRatingRepository
                .findByUserIdAndSerieIdAndSeasonNumber(userId, serieId, seasonNumber)
                .orElse(null);
    }

    @Transactional
    public void deleteSeasonRating(String serieId, int seasonNumber, String email) {
        Long userId = authService.getUserIdByIdentifier(email);
        if (userId == null) return;
        seasonRatingRepository.deleteByUserIdAndSerieIdAndSeasonNumber(userId, serieId, seasonNumber);
        log.info("Avaliação da temporada {} da série {} removida (userId={})", seasonNumber, serieId, userId);
    }
}
