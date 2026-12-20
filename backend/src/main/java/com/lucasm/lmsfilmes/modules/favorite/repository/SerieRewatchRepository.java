package com.lucasm.lmsfilmes.modules.favorite.repository;

import com.lucasm.lmsfilmes.modules.favorite.model.SerieRewatch;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface SerieRewatchRepository extends JpaRepository<SerieRewatch,UUID> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<SerieRewatch> findByUserIdAndSerieIdAndActiveTrue(Long userId, String serieId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<SerieRewatch> findByIdAndUserIdAndSerieId(UUID id, Long userId, String serieId);

    interface ActiveReview {
        String getSerieId();
        UUID getId();
    }

    List<ActiveReview> findByUserIdAndSerieIdInAndActiveTrue(Long userId, java.util.Collection<String> ids);

    interface Summary {
        UUID getId();
        SerieRewatch.State getState();
        LocalDateTime getStartedAt();
        LocalDateTime getEndedAt();
        int getWatchedCount();
    }

    List<Summary> findByUserIdAndSerieIdOrderByStartedAtDesc(Long userId, String serieId);
}
