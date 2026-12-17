package com.lucasm.lmsfilmes.modules.rating.repository;

import com.lucasm.lmsfilmes.modules.rating.dto.RecommendationPageDTO.Reference;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

@Repository
@RequiredArgsConstructor
public class RecommendationLibrary {
    private final NamedParameterJdbcTemplate db;

    // Os nomes das tabelas vêm das duas alternativas fixas. Valores da conta são parâmetros.
    public List<Reference> references(long userId, boolean movie, int limit) {
        String table = movie ? "movies" : "series";
        String id = movie ? "movie_id" : "serie_id";
        String sql = """
                select a.media_id, t.title, a.rating, a.fav
                from (
                    select media_id, max(score) as rating, max(fav) as fav,
                           max(repeats) as repeats, max(rated_at) as rated_at
                    from (
                        select %1$s as media_id, rating as score, 0 as fav,
                               coalesce(rewatch_count, 0) as repeats, created_at as rated_at
                        from ratings_%2$s where user_id = :uid and rating is not null
                        union all
                        select %1$s, null, 1, 0, null
                        from favorite_%2$s where user_id = :uid and is_favorite = true
                    ) signals group by media_id
                ) a
                left join %2$s t on t.%1$s = a.media_id
                where (a.rating between 7 and 10 or a.rating is null)
                order by (coalesce(a.rating, 8) + a.fav * 1.5) desc,
                         a.repeats desc, a.rated_at desc nulls last, a.media_id
                limit :cap
                """.formatted(id, table);
        var params = new MapSqlParameterSource("uid", userId).addValue("cap", limit);
        return db.query(sql, params, (rs, n) -> {
            String media = rs.getString("media_id");
            if (media == null || !media.matches("[1-9][0-9]{0,9}")) return null;
            return new Reference(Long.parseLong(media), rs.getString("title"),
                    rs.getObject("rating", Double.class), rs.getInt("fav") == 1);
        }).stream().filter(java.util.Objects::nonNull).toList();
    }

    // Consulta só os candidatos desta rodada, inclusive séries com progresso mas sem nota.
    public Set<Long> known(long userId, boolean movie, Set<Long> candidates) {
        if (candidates.isEmpty()) return Set.of();
        String sql = movie ? """
                select movie_id from ratings_movies where user_id = :uid and movie_id in (:ids)
                union all select movie_id from favorite_movies where user_id = :uid and is_favorite = true and movie_id in (:ids)
                union all select movie_id from watchlist_movies where user_id = :uid and movie_id in (:ids)
                """ : """
                select serie_id from ratings_series where user_id = :uid and serie_id in (:ids)
                union all select serie_id from favorite_series where user_id = :uid and is_favorite = true and serie_id in (:ids)
                union all select serie_id from watchlist_series where user_id = :uid and serie_id in (:ids)
                union all select distinct serie_id from ratings_seasons where user_id = :uid and serie_id in (:ids)
                union all select distinct serie_id from ratings_episodes where user_id = :uid and serie_id in (:ids)
                union all select distinct serie_id from watched_episodes where user_id = :watcher and serie_id in (:ids)
                """;
        var params = new MapSqlParameterSource("uid", userId).addValue("watcher", Long.toString(userId))
                .addValue("ids", candidates.stream().map(String::valueOf).toList());
        return db.queryForList(sql, params, String.class).stream().map(Long::valueOf).collect(Collectors.toSet());
    }
}
