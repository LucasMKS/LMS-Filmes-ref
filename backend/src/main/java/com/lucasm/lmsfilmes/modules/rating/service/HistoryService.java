package com.lucasm.lmsfilmes.modules.rating.service;

import com.lucasm.lmsfilmes.core.exception.InputValidationException;
import com.lucasm.lmsfilmes.core.exception.ResourceNotFoundException;
import com.lucasm.lmsfilmes.modules.auth.service.AuthService;
import com.lucasm.lmsfilmes.modules.rating.dto.HistoryPageDTO;
import com.lucasm.lmsfilmes.modules.rating.dto.HistoryPageDTO.Entry;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.Year;
import java.time.format.DateTimeParseException;
import java.util.Arrays;
import java.util.List;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class HistoryService {
    private static final int PAGE_SIZE = 24;
    private final NamedParameterJdbcTemplate db;
    private final AuthService authService;

    // Somente estas fontes podem compor a consulta. Os filtros da URL não entram no SQL.
    private enum Source {
        MOVIE("movie", "ratings_movies", "movie_id", "null", "null", "greatest(coalesce(rewatch_count, 0), 0)"),
        SERIE("serie", "ratings_series", "serie_id", "null", "null", "greatest(coalesce(rewatch_count, 0), 0)"),
        SEASON("season", "ratings_seasons", "serie_id", "season_number", "null", "0"),
        EPISODE("episode", "ratings_episodes", "serie_id", "season_number", "episode_number", "0"),
        WATCHED("watched", "watched_episodes", "serie_id", "season_number", "episode_number", "0");

        final String type, columns, from, date;

        Source(String type, String table, String media, String season, String episode, String repeats) {
            this.type = type;
            boolean watched = type.equals("watched");
            date = watched ? "watched_at" : "created_at";
            from = " from " + table + " where user_id = " + (watched ? ":watcher" : ":uid and rating is not null")
                    + " and " + date + " is not null";
            columns = "select '" + type + "' as kind, id, " + date + " as event_at, " + media + " as media_id, "
                    + "cast(" + season + " as integer) as season_no, cast(" + episode + " as integer) as episode_no, "
                    + (watched ? "cast(null as double precision)" : "rating") + " as score, " + repeats + " as repeats";
        }

        String yearFilter() {
            return " and " + date + " >= :start and " + date + " < :end";
        }

        String query(Integer year, Cursor cursor) {
            String filter = year == null ? "" : yearFilter();
            if (cursor != null) {
                // Um lote de episódios pode compartilhar a mesma data, até o microssegundo.
                if (type.equals(cursor.type)) {
                    filter += " and (" + date + " < :before or (" + date + " = :before and id < :lastId))";
                } else {
                    filter += " and " + date + (type.compareTo(cursor.type) > 0 ? " <= :before" : " < :before");
                }
            }
            return "(" + columns + from + filter + " order by event_at desc, id desc limit :batch)";
        }
    }

    private record Cursor(LocalDateTime date, String type, long id) {
        static Cursor parse(String value, String filter) {
            if (value == null) return null;
            if (value.length() <= 64) {
                String[] parts = value.split("_", -1);
                if (parts.length == 3 && (filter.equals("all") || filter.equals(parts[1]))
                        && Arrays.stream(Source.values()).anyMatch(s -> s.type.equals(parts[1]))) {
                    try {
                        var time = LocalDateTime.parse(parts[0]);
                        long id = Long.parseLong(parts[2]);
                        if (id > 0 && time.getYear() >= 1 && time.getYear() <= 9999) {
                            return new Cursor(time, parts[1], id);
                        }
                    } catch (DateTimeParseException | NumberFormatException ignored) {
                        // Retorna a mesma resposta para todos os cursores inválidos.
                    }
                }
            }
            throw new InputValidationException("Posição inválida no histórico.");
        }
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public HistoryPageDTO getHistory(String email, Integer year, String type, String cursor) {
        int current = Year.now().getValue();
        if (year != null && (year < 1900 || year > current)) {
            throw new InputValidationException("Ano inválido.");
        }
        var sources = Arrays.stream(Source.values()).filter(s -> "all".equals(type) || s.type.equals(type)).toList();
        if (sources.isEmpty()) throw new InputValidationException("Tipo de atividade inválido.");
        var after = Cursor.parse(cursor, type);
        Long uid = authService.getUserIdByIdentifier(email);
        if (uid == null) throw new ResourceNotFoundException("Conta não encontrada");
        var args = new MapSqlParameterSource("uid", uid).addValue("watcher", uid.toString())
                .addValue("batch", PAGE_SIZE + 1);
        if (year != null) {
            var start = Year.of(year).atDay(1).atStartOfDay();
            args.addValue("start", start).addValue("end", start.plusYears(1));
        }
        if (after != null) args.addValue("before", after.date).addValue("lastId", after.id);

        String events = sources.stream().map(s -> s.query(year, after)).collect(Collectors.joining(" union all "));
        // Limita o resultado antes de buscar capas e títulos no catálogo local.
        var rows = db.query("""
                select e.*, coalesce(m.title, s.title) as title, coalesce(m.poster_path, s.poster_path) as poster
                from (select * from (%s) events order by event_at desc, kind, id desc limit :batch) e
                left join movies m on e.kind = 'movie' and m.movie_id = e.media_id
                left join series s on e.kind <> 'movie' and s.serie_id = e.media_id
                order by e.event_at desc, e.kind, e.id desc
                """.formatted(events), args, (rs, n) -> new Entry(
                rs.getString("kind") + "_" + rs.getLong("id"), rs.getString("kind"),
                rs.getObject("event_at", LocalDateTime.class), rs.getString("media_id"),
                rs.getString("title"), rs.getString("poster"), rs.getObject("season_no", Integer.class),
                rs.getObject("episode_no", Integer.class), rs.getObject("score", Double.class), rs.getInt("repeats")));

        String next = null;
        if (rows.size() > PAGE_SIZE) {
            rows.removeLast();
            var last = rows.getLast();
            next = last.date() + "_" + last.key();
        }
        return new HistoryPageDTO(rows, next, after == null ? activityYears(db, args, current) : List.of());
    }

    // O histórico e a retrospectiva partem das mesmas atividades datadas da conta.
    static List<Integer> activityYears(NamedParameterJdbcTemplate db, MapSqlParameterSource args, int current) {
        String available = Arrays.stream(Source.values())
                .map(s -> "select cast(extract(year from " + s.date + ") as integer) as yr" + s.from)
                .collect(Collectors.joining(" union "));
        return db.queryForList(available + " order by yr desc", args, Integer.class).stream()
                .filter(y -> y >= 1900 && y <= current).toList();
    }

    static final String YEAR_EVENTS = Arrays.stream(Source.values())
            .map(s -> s.columns + s.from + s.yearFilter())
            .collect(Collectors.joining(" union all "));

    // Seleciona três notas de cada tabela antes de consultar os dados do catálogo.
    static final String YEAR_TOP_RATINGS = Arrays.stream(Source.values())
            .filter(s -> s != Source.WATCHED)
            .map(s -> "(" + s.columns + s.from + s.yearFilter()
                    + " order by score desc, event_at desc, media_id, season_no, episode_no, id desc limit 3)")
            .collect(Collectors.joining(" union all "));
}
