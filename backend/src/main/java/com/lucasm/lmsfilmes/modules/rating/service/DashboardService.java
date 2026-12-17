package com.lucasm.lmsfilmes.modules.rating.service;

import com.lucasm.lmsfilmes.core.exception.ResourceNotFoundException;
import com.lucasm.lmsfilmes.modules.auth.service.AuthService;
import com.lucasm.lmsfilmes.modules.rating.dto.DashboardStatsDTO;
import com.lucasm.lmsfilmes.modules.rating.dto.DashboardStatsDTO.*;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.Year;
import java.util.ArrayList;
import java.util.List;

@Service
@RequiredArgsConstructor
public class DashboardService {
    private final NamedParameterJdbcTemplate db;
    private final AuthService authService;

    private static final String YEARS = """
            select distinct cast(extract(year from activity) as integer) as activity_year
            from (
              select created_at as activity from ratings_movies where user_id = :uid and rating is not null
              union all
              select created_at from ratings_series where user_id = :uid and rating is not null
              union all
              select watched_at from watched_episodes where user_id = :episodeUser
            ) history where activity is not null order by activity_year desc
            """;

    private static final String TITLES = """
            select 'movie' as kind, movie_id as media_id, rating, created_at, greatest(coalesce(rewatch_count, 0), 0) as repeats
            from ratings_movies where user_id = :uid and rating is not null
            union all
            select 'serie', serie_id, rating, created_at, 0
            from ratings_series where user_id = :uid and rating is not null
            """;

    private static final String LIBRARY = """
            select
              (select count(*) from watchlist_movies where user_id = :uid) +
              (select count(*) from watchlist_series where user_id = :uid
               and coalesce(status, 'PLAN_TO_WATCH') not in ('DROPPED','COMPLETED')) as pending,
              (select count(*) from watchlist_series where user_id = :uid and status = 'COMPLETED') as tracking,
              (select count(*) from custom_lists where user_id = :uid) +
              (select count(*) from actor_lists where user_id = :uid) as lists,
              (select count(*) from custom_list_items i join custom_lists l on l.id=i.custom_list_id where l.user_id=:uid) +
              (select count(*) from actor_list_items i join actor_lists l on l.id=i.actor_list_id where l.user_id=:uid) as items
            """;

    // Uma única visão da conta. Nem históricos completos nem comentários passam pela aplicação.
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public DashboardStatsDTO getUserStats(String email, Integer year) {
        Long userId = authService.getUserIdByIdentifier(email);
        if (userId == null) throw new ResourceNotFoundException("Conta não encontrada");
        var args = new MapSqlParameterSource("uid", userId).addValue("episodeUser", userId.toString());
        String titles = "select * from (" + TITLES + ") rated";
        String episodes = "select count(*) from watched_episodes where user_id = :episodeUser";
        if (year != null) {
            var start = LocalDate.of(year, 1, 1).atStartOfDay();
            args.addValue("start", start).addValue("end", start.plusYears(1));
            titles += " where created_at >= :start and created_at < :end";
            episodes += " and watched_at >= :start and watched_at < :end";
        }

        int currentYear = Year.now().getValue();
        List<Integer> years = db.queryForList(YEARS, args, Integer.class).stream()
                .filter(y -> y >= 1900 && y <= currentYear).toList();
        long watched = db.queryForObject(episodes, args, Long.class);
        var library = db.queryForObject(LIBRARY, args, (rs,n) -> new Library(rs.getLong("pending"),
                rs.getLong("tracking"), rs.getLong("lists"), rs.getLong("items")));
        var bands = new ArrayList<Band>();
        var movies = new Totals();
        var series = new Totals();
        // A faixa 4 representa as notas abaixo de 5, como no filtro de Minhas avaliações.
        db.query("""
                select bucket,
                       count(case when kind='movie' then 1 end) as movies,
                       count(case when kind='serie' then 1 end) as series,
                       sum(case when kind='movie' then rating else 0 end) as movie_sum,
                       sum(case when kind='serie' then rating else 0 end) as series_sum,
                       sum(repeats) as repeats
                from (select cast(least(10, greatest(4, floor(rating))) as integer) as bucket,
                             kind, rating, repeats from (%s) titles) buckets
                group by bucket order by bucket
                """.formatted(titles), args, rs -> {
            long m = rs.getLong("movies"), s = rs.getLong("series");
            movies.add(m,rs.getDouble("movie_sum"),rs.getLong("repeats"));
            series.add(s,rs.getDouble("series_sum"),0);
            bands.add(new Band(rs.getInt("bucket"),m,s));
        });

        List<RecentTitle> recent = db.query("""
                select r.kind, r.media_id, r.rating,
                       coalesce(m.title, s.title) as title, coalesce(m.poster_path, s.poster_path) as poster
                from (select * from (%s) titles where created_at is not null
                      order by created_at desc, kind, media_id limit 6) r
                left join movies m on r.kind='movie' and m.movie_id=r.media_id
                left join series s on r.kind='serie' and s.serie_id=r.media_id
                order by r.created_at desc, r.kind, r.media_id
                """.formatted(titles), args, (rs,n) -> new RecentTitle(rs.getString("kind"),
                rs.getString("media_id"),rs.getString("title"),rs.getString("poster"),rs.getDouble("rating")));

        // totalMovies mantém o contrato anterior, com as revisões. As médias usam títulos distintos.
        long plays = movies.count + movies.repeats;
        long minutes = estimatedMinutes(plays, watched);
        return new DashboardStatsDTO(plays, movies.count, series.count, watched, minutes, minutes / 60, minutes / 1440,
                mean(movies.sum, movies.count), mean(series.sum, series.count),
                mean(movies.sum + series.sum, movies.count + series.count), years, bands, recent, library);
    }

    static long estimatedMinutes(long plays, long watched) {
        return plays * 120 + watched * 45;
    }

    static double mean(double sum, long count) {
        return count == 0 ? 0 : Math.round(sum * 10 / count) / 10.0;
    }

    private static class Totals {
        long count, repeats;
        double sum;

        void add(long titles, double ratings, long rewatches) {
            count += titles;
            sum += ratings;
            repeats += rewatches;
        }
    }
}
