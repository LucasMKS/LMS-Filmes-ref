package com.lucasm.lmsfilmes.modules.favorite.repository;

import com.lucasm.lmsfilmes.modules.favorite.model.WatchlistSerie;
import com.lucasm.lmsfilmes.modules.favorite.model.WatchlistStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

@Repository
public interface WatchlistSerieRepository extends JpaRepository<WatchlistSerie, Long> {
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select w from WatchlistSerie w where w.userId=:userId and w.serieId=:serieId")
    Optional<WatchlistSerie> lockForRewatch(@Param("userId") Long userId, @Param("serieId") String serieId);

    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select w from WatchlistSerie w where w.userId=:userId and w.serieId in :ids order by w.serieId")
    List<WatchlistSerie> lockForEpisodeBatch(@Param("userId") Long userId, @Param("ids") Collection<String> ids);

    // A avaliação e o acompanhamento participam da mesma transação.
    @Modifying
    @Query(value = """
        INSERT INTO watchlist_series (user_id, serie_id, added_at, status)
        VALUES (:userId, :serieId, CURRENT_TIMESTAMP, 'COMPLETED')
        ON CONFLICT (user_id, serie_id) DO UPDATE SET status = 'COMPLETED'
        WHERE watchlist_series.status IS DISTINCT FROM 'COMPLETED'
        """, nativeQuery = true)
    int trackRated(@Param("userId") Long userId, @Param("serieId") String serieId);

    Optional<WatchlistSerie> findByUserIdAndSerieId(Long userId, String serieId);
    List<WatchlistSerie> findByUserIdOrderByAddedAtDesc(Long userId);
    List<WatchlistSerie> findByUserIdAndStatusOrderByAddedAtDesc(Long userId, WatchlistStatus status);
    List<WatchlistSerie> findByUserIdAndSerieIdIn(Long userId, Collection<String> serieIds);
    List<WatchlistSerie> findByStatusIn(Collection<WatchlistStatus> statuses);
    void deleteByUserIdAndSerieId(Long userId, String serieId);
}
