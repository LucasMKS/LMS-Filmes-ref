package com.lucasm.lmsfilmes.modules.rating.service;

import com.lucasm.lmsfilmes.core.exception.InputValidationException;
import com.lucasm.lmsfilmes.core.exception.ResourceNotFoundException;
import com.lucasm.lmsfilmes.modules.auth.service.AuthService;
import com.lucasm.lmsfilmes.modules.rating.dto.RetrospectiveDTO;
import com.lucasm.lmsfilmes.modules.rating.dto.RetrospectiveDTO.*;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.Year;
import java.util.List;
import java.util.stream.IntStream;

@Service
@RequiredArgsConstructor
public class RetrospectiveService {
    private final NamedParameterJdbcTemplate db;
    private final AuthService auth;

    // No máximo 366 linhas, mesmo quando muitos episódios são marcados em lote.
    private static final String DAILY = """
            select cast(event_at as date) as activity_date, count(*) as activities,
                   count(case when kind='movie' then 1 end) as movies,
                   count(case when kind='serie' then 1 end) as series_count,
                   count(case when kind='watched' then 1 end) as watched,
                   sum(case when kind='movie' then repeats else 0 end) as replays,
                   sum(case when kind in ('movie','serie') then score else 0 end) as total_score
            from (%s) events group by cast(event_at as date) order by activity_date
            """.formatted(HistoryService.YEAR_EVENTS);

    private static final String BEST = """
            select r.kind, r.media_id, r.score, r.season_no, r.episode_no, coalesce(m.title, s.title) as title,
                   coalesce(m.poster_path, s.poster_path) as poster
            from (%s) r
            left join movies m on r.kind='movie' and m.movie_id=r.media_id
            left join series s on r.kind<>'movie' and s.serie_id=r.media_id
            order by r.score desc, r.event_at desc, r.kind, r.media_id, r.season_no, r.episode_no, r.id desc
            """.formatted(HistoryService.YEAR_TOP_RATINGS);

    private static final String SHOWS = """
            select w.serie_id, s.title, s.poster_path, w.episodes
            from (select serie_id, count(*) as episodes from watched_episodes
                  where user_id=:watcher and watched_at>=:start and watched_at<:end
                  group by serie_id order by episodes desc, serie_id limit 3) w
            left join series s on s.serie_id=w.serie_id
            order by w.episodes desc, w.serie_id
            """;

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public RetrospectiveDTO get(String email, Integer selected) {
        int current = Year.now().getValue();
        if (selected != null && (selected < 1900 || selected > current)) {
            throw new InputValidationException("Ano inválido.");
        }
        Long uid = auth.getUserIdByIdentifier(email);
        if (uid == null) throw new ResourceNotFoundException("Conta não encontrada");
        var args = new MapSqlParameterSource("uid", uid).addValue("watcher", uid.toString());
        var years = HistoryService.activityYears(db, args, current);
        int year = selected != null ? selected : years.stream().findFirst().orElse(current);
        var start = Year.of(year).atDay(1).atStartOfDay();
        args.addValue("start", start).addValue("end", start.plusYears(1));

        var days = db.query(DAILY, args, (rs,n) -> new Day(rs.getObject("activity_date", LocalDate.class),
                rs.getLong("activities"), rs.getLong("movies"), rs.getLong("series_count"),
                rs.getLong("watched"), rs.getLong("replays"), rs.getDouble("total_score")));
        long films = 0, series = 0, episodes = 0, replays = 0;
        double scores = 0;
        int longest = 0, streak = 0;
        LocalDate previous = null, streakStart = null;
        long[] events = new long[12];
        int[] dates = new int[12];
        for (Day day : days) {
            int month = day.date.getMonthValue()-1;
            events[month] += day.activities;
            dates[month]++;
            films += day.movies;
            series += day.series;
            episodes += day.watched;
            replays += day.replays;
            scores += day.score;
            streak = previous != null && previous.plusDays(1).equals(day.date) ? streak + 1 : 1;
            if (streak > longest) {
                longest = streak;
                streakStart = day.date.minusDays(streak-1);
            }
            previous = day.date;
        }
        var months = IntStream.range(0,12).mapToObj(i -> new Month(i+1,events[i],dates[i])).toList();
        boolean hasRatings = days.stream().anyMatch(day -> day.activities > day.watched);
        List<Title> topRated = !hasRatings ? List.of() : db.query(BEST, args, (rs,n) -> new Title(
                rs.getString("kind"), rs.getString("media_id"), rs.getString("title"),
                rs.getString("poster"), rs.getDouble("score"), rs.getObject("season_no", Integer.class),
                rs.getObject("episode_no", Integer.class)));
        // Mantém o ranking misto para versões anteriores do app.
        var best = topRated.stream().filter(item -> item.type().equals("movie") || item.type().equals("serie"))
                .limit(3).toList();
        List<Show> shows = episodes == 0 ? List.of() : db.query(SHOWS,args,(rs,n) -> new Show(
                rs.getString("serie_id"),rs.getString("title"),rs.getString("poster_path"),rs.getLong("episodes")));
        return new RetrospectiveDTO(year, years, films, series, episodes, replays,
                DashboardService.estimatedMinutes(films+replays, episodes),
                films+series == 0 ? null : DashboardService.mean(scores, films+series),
                days.size(), longest, streakStart, months, best, shows, topRated);
    }

    private record Day(LocalDate date, long activities, long movies, long series, long watched, long replays, double score) {}
}
