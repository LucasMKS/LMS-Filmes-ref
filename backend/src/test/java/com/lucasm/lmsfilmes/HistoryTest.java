package com.lucasm.lmsfilmes;

import com.lucasm.lmsfilmes.core.exception.InputValidationException;
import com.lucasm.lmsfilmes.core.exception.ResourceNotFoundException;
import com.lucasm.lmsfilmes.modules.auth.service.AuthService;
import com.lucasm.lmsfilmes.modules.rating.controller.HistoryController;
import com.lucasm.lmsfilmes.modules.rating.controller.RetrospectiveController;
import com.lucasm.lmsfilmes.modules.rating.service.RetrospectiveService;
import com.lucasm.lmsfilmes.modules.rating.dto.HistoryPageDTO.Entry;
import com.lucasm.lmsfilmes.modules.rating.service.HistoryService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.core.Authentication;

import java.time.Year;
import java.util.HashSet;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class HistoryTest {
    private RetrospectiveService review;
    private HistoryService history;
    private JdbcTemplate sql;

    @BeforeEach void setup() {
        String url = System.getProperty("history.test.url","jdbc:h2:mem:" + UUID.randomUUID() + ";DB_CLOSE_DELAY=-1");
        assertTrue(url.startsWith("jdbc:h2:mem:") || url.matches("jdbc:postgresql://127[.]0[.]0[.]1:[0-9]+/lms_dashboard_test"));
        var source = url.startsWith("jdbc:h2:") ? new DriverManagerDataSource(url) :
                new DriverManagerDataSource(url, "dashboard_test", System.getenv("PGPASSWORD"));
        var auth = mock(AuthService.class);
        when(auth.getUserIdByIdentifier("lucas")).thenReturn(7L);
        when(auth.getUserIdByIdentifier("other")).thenReturn(8L);
        when(auth.getUserIdByIdentifier("unknown")).thenReturn(null);
        when(auth.getUserIdByIdentifier("leap")).thenReturn(19L);
        sql = new JdbcTemplate(source);
        review = new RetrospectiveService(new NamedParameterJdbcTemplate(sql),auth);
        history = new HistoryService(new NamedParameterJdbcTemplate(sql), auth);
        sql.execute("create table if not exists ratings_movies(id bigint, user_id bigint, movie_id varchar, created_at timestamp, rating double precision, rewatch_count int)");
        sql.execute("create table if not exists ratings_series(id bigint, user_id bigint, serie_id varchar, created_at timestamp, rating double precision, rewatch_count int)");
        sql.execute("create table if not exists ratings_seasons(id bigint, user_id bigint, serie_id varchar, created_at timestamp, rating double precision, season_number int)");
        sql.execute("create table if not exists ratings_episodes(id bigint, user_id bigint, serie_id varchar, created_at timestamp, rating double precision, season_number int, episode_number int)");
        sql.execute("create table if not exists watched_episodes(id bigint, user_id varchar, serie_id varchar, watched_at timestamp, season_number int, episode_number int)");
        sql.execute("create table if not exists movies(movie_id varchar, title varchar, poster_path varchar)");
        sql.execute("create table if not exists series(serie_id varchar, title varchar, poster_path varchar)");
        if (sql.queryForObject("select count(*) from ratings_movies", Long.class)>0) return;
        sql.update("insert into movies values ('9','Filme','/movie.jpg')");
        sql.update("insert into series values ('9','Série','/serie.jpg')");
        sql.update("""
                insert into ratings_movies values (1,7,'9','2024-12-31 23:59:59.999999',0,3),
                (2,8,'9','2022-02-15',10,0),(3,7,'4',null,9,0),(4,7,'5','2019-10-05',null,0)
                """);
        sql.update("insert into ratings_series values (1,7,'9','2025-01-01',8,2)");
        sql.update("insert into ratings_seasons values (1,7,'9','2025-01-01',9,0)");
        sql.update("insert into ratings_episodes values (1,7,'9','2025-01-01',8.5,0,1)");
        sql.update("insert into watched_episodes values (1,'7','55','2023-01-01',1,1),(2,'8','9','2021-02-10',1,1)");
        for (int i = 1; i <= 46; i++) {
            sql.update("insert into watched_episodes values (?, '7', '9', '2025-01-01', 2, ?)", i+2, i);
        }
    }

    @Test void pageBoundariesHandleBatchesAndNewerActivity() {
        var page = history.getHistory("lucas",null,"all",null);
        assertEquals(List.of(2025,2024,2023),page.years());
        assertEquals(24,page.items().size());
        assertEquals(List.of("episode_1","season_1","serie_1","watched_48"),
                page.items().stream().limit(4).map(Entry::key).toList());
        assertEquals(0,page.items().getFirst().season());
        assertEquals(8.5,page.items().getFirst().rating());
        assertEquals(2,page.items().get(2).repeats());
        var keys = new HashSet<String>();
        page.items().forEach(e -> assertTrue(keys.add(e.key())));
        sql.update("insert into watched_episodes values (49,'7','9','2025-01-02',2,47)");
        try {
            assertNotNull(page.nextCursor());
            var more = history.getHistory("lucas",null,"all",page.nextCursor());
            assertTrue(more.years().isEmpty());
            assertEquals(24,more.items().size());
            more.items().forEach(e -> assertTrue(keys.add(e.key())));
            assertNotNull(more.nextCursor());
            var last = history.getHistory("lucas",null,"all",more.nextCursor());
            last.items().forEach(e -> assertTrue(keys.add(e.key())));
            assertEquals(51,keys.size());
            assertEquals(List.of("watched_3","movie_1","watched_1"),last.items().stream().map(Entry::key).toList());
            assertNull(last.items().getLast().title());
            assertNull(last.nextCursor());
        } finally {
            sql.update("delete from watched_episodes where id=49");
        }
    }

    @Test void yearTypeAndRewatches() {
        var auth = mock(Authentication.class);
        when(auth.getName()).thenReturn("lucas");
        var controller = new HistoryController(history);
        assertThrows(InputValidationException.class, () -> controller.getHistory(auth,"ano","movie",null));
        var page = controller.getHistory(auth,"2024","movie",null);
        assertEquals(1,page.items().size());
        var film = page.items().getFirst();
        assertEquals("Filme",film.title());
        assertEquals(0.0,film.rating());
        assertEquals(3,film.repeats());
        assertNull(film.episode());
        assertTrue(history.getHistory("lucas",2025,"movie",null).items().isEmpty());
        var season = history.getHistory("lucas",2025,"season",null).items().getFirst();
        assertEquals("/serie.jpg",season.posterPath());
        var episodes = history.getHistory("lucas",2025,"watched",null);
        assertNull(episodes.items().getFirst().rating());
        assertEquals(22,history.getHistory("lucas",2025,"watched",episodes.nextCursor()).items().size());
    }

    @Test void sameDateContinuesOnTheNextSource() {
        for (int i=2; i<=24; i++) {
            sql.update("insert into ratings_episodes values (?,7,'9','2025-01-01',7,0,?)",i,i);
        }
        try {
            var first=history.getHistory("lucas",2025,"all",null);
            assertEquals("episode_1",first.items().getLast().key());
            var second=history.getHistory("lucas",2025,"all",first.nextCursor());
            assertEquals("season_1",second.items().getFirst().key());
        } finally {
            sql.update("delete from ratings_episodes where id between 2 and 24");
        }
    }

    @Test void retrospectiveUsesLatestActiveYearAndKeepsActivitySeparateFromTime() {
        var data = review.get("lucas",null);
        assertEquals(2025,data.year());
        assertEquals(List.of(2025,2024,2023),data.years());
        assertEquals(1,data.activeDays());
        assertEquals(1,data.longestStreak());
        assertEquals(12,data.months().size());
        assertEquals(49,data.months().getFirst().activities());
        assertEquals(46,data.mostWatched().getFirst().episodes());
        assertEquals(46*45,data.estimatedMinutes());
        assertEquals("Série",data.bestRated().getFirst().title());
        assertEquals(8.0,data.averageRating());
        var older = review.get("lucas",2024);
        assertEquals(0.0,older.averageRating());
        assertEquals(3,older.movieReplays());
        assertEquals(480,older.estimatedMinutes());
        assertEquals(1,older.months().getLast().activities());
        assertEquals("Filme",older.bestRated().getFirst().title());
        var watched = review.get("lucas",2023);
        assertNull(watched.averageRating());
        assertNull(watched.mostWatched().getFirst().title());
        assertEquals(45,watched.estimatedMinutes());
        assertTrue(watched.bestRated().isEmpty());
        assertTrue(watched.topRated().isEmpty());
    }

    @Test void retrospectiveHandlesLeapDaysTiesAndTopThree() {
        sql.update("""
            insert into ratings_movies values
            (51,19,'1','2024-02-28',9,0),(52,19,'2','2024-02-29',10,0),
            (53,19,'3','2024-03-01',9,0),(54,19,'4','2024-03-03',7,0)
            """);
        try {
            var data=review.get("leap",2024);
            assertEquals(4,data.activeDays());
            assertEquals(3,data.longestStreak());
            assertEquals("2024-02-28",data.streakStart().toString());
            assertEquals(2,data.months().get(1).activeDays());
            assertEquals(8.8,data.averageRating());
            assertEquals(List.of("2","3","1"),data.bestRated().stream().map(t->t.id()).toList());
        } finally {
            sql.update("delete from ratings_movies where user_id=19");
        }
    }

    @Test void retrospectiveRanksEachTypeSeparatelyAndKeepsTheMixedTopThree() {
        try {
            for (int i = 0; i < 4; i++) {
                String id = Integer.toString(9 + i);
                sql.update("insert into ratings_movies values (?,19,?,'2025-01-01',?,0)", 51+i, id, 8-i);
                sql.update("insert into ratings_series values (?,19,?,'2025-01-01',?,0)", 51+i, id, 8.5-i);
                sql.update("insert into ratings_seasons values (?,19,'9','2025-01-01',?,?)", 51+i, 9-i, i);
                sql.update("insert into ratings_episodes values (?,19,'9','2025-01-01',10,0,?)", 51+i, 4-i);
            }
            sql.update("insert into ratings_episodes values (55,19,'9','2025-01-02',null,1,1)");
            sql.update("insert into ratings_seasons values (55,19,'9','2026-01-01',10,4)");
            var data = review.get("leap", 2025);
            assertEquals(12, data.topRated().size());
            assertEquals(6.8, data.averageRating());
            assertEquals(List.of("serie9","movie9","serie10"),
                    data.bestRated().stream().map(item -> item.type()+item.id()).toList());
            assertEquals("Série", data.bestRated().getFirst().title());
            assertEquals("Filme", data.bestRated().get(1).title());
            for (String type : List.of("serie", "movie", "season", "episode")) {
                var top = data.topRated().stream().filter(item -> item.type().equals(type)).toList();
                assertEquals(3, top.size());
                assertEquals(type.equals("movie") ? "/movie.jpg" : "/serie.jpg", top.getFirst().posterPath());
                if (type.equals("episode")) {
                    assertEquals(List.of(1,2,3), top.stream().map(item -> item.episode()).toList());
                    assertEquals(0, top.getFirst().season());
                } else if (type.equals("season")) {
                    assertEquals(List.of(0,1,2), top.stream().map(item -> item.season()).toList());
                    assertNull(top.getFirst().episode());
                } else {
                    assertEquals(List.of("9","10","11"), top.stream().map(item -> item.id()).toList());
                    assertNull(top.getFirst().season());
                }
            }
        } finally {
            for (String table : List.of("ratings_movies","ratings_series","ratings_seasons","ratings_episodes")) {
                sql.update("delete from " + table + " where user_id=19");
            }
        }
    }

    @Test void retrospectiveIncludesRatingsWithoutAParentSeriesRatingOrWatchedEpisodes() {
        try {
            sql.update("insert into ratings_seasons values (61,19,'9','2024-12-31 23:59:59',9,1)");
            sql.update("insert into ratings_episodes values (61,19,'9','2024-01-01',9,1,3)");
            var data = review.get("leap", 2024);
            assertNull(data.averageRating());
            assertTrue(data.bestRated().isEmpty());
            assertTrue(data.mostWatched().isEmpty());
            assertEquals(List.of("season","episode"), data.topRated().stream().map(item -> item.type()).toList());
        } finally {
            sql.update("delete from ratings_episodes where user_id=19");
            sql.update("delete from ratings_seasons where user_id=19");
        }
    }

    @Test void privateRetrospectiveValidatesAccountAndYear() {
        var controller = new RetrospectiveController(review);
        var account = mock(Authentication.class);
        when(account.getName()).thenReturn("other");
        var response = controller.get(account,"2025");
        assertEquals("no-store",response.getHeaders().getCacheControl());
        var empty = response.getBody();
        assertNotNull(empty);
        assertEquals(List.of(2022,2021),empty.years());
        assertEquals(0,empty.activeDays());
        assertNull(empty.streakStart());
        assertTrue(empty.bestRated().isEmpty());
        assertTrue(empty.topRated().isEmpty());
        assertThrows(ResourceNotFoundException.class,()->review.get("unknown",null));
        for (String invalid : List.of("1899","abc","9999","2025-01")) {
            assertThrows(InputValidationException.class,()->controller.get(account,invalid));
        }
    }

    @Test void accountAndParameters() {
        var other = history.getHistory("other",null,"all",null);
        assertEquals(List.of(2022,2021),other.years());
        assertEquals(2,other.items().size());
        var token = history.getHistory("lucas",null,"all",null).nextCursor();
        assertEquals(other.items(),history.getHistory("other",null,"all",token).items());
        assertThrows(ResourceNotFoundException.class, ()->history.getHistory("unknown",null,"all",null));
        assertThrows(InputValidationException.class, ()->history.getHistory("lucas",null,"invalid",null));
        for (int year : List.of(1899, Year.now().getValue()+1)) {
            assertThrows(InputValidationException.class, ()->history.getHistory("lucas",year,"all",null));
        }
        for (String cursor : List.of("", "bad", "x".repeat(128), "2023-02-30T00:00_movie_2",
                "2020-01-01T00:00_movie_-2", "2025-01-01T00:00_other_4", token)) {
            assertThrows(InputValidationException.class, ()->history.getHistory("lucas",null,"movie",cursor));
        }
    }
}
