package com.lucasm.lmsfilmes.modules.rating.repository;

import com.lucasm.lmsfilmes.modules.rating.model.RatingSeason;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface SeasonRatingRepository extends JpaRepository<RatingSeason, Long> {

    Optional<RatingSeason> findByUserIdAndSerieIdAndSeasonNumber(Long userId, String serieId, int seasonNumber);

    List<RatingSeason> findByUserIdAndSerieIdOrderBySeasonNumberAsc(Long userId, String serieId);

    void deleteByUserIdAndSerieIdAndSeasonNumber(Long userId, String serieId, int seasonNumber);
}
