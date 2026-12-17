package com.lucasm.lmsfilmes;

import com.lucasm.lmsfilmes.core.exception.ResourceNotFoundException;
import com.lucasm.lmsfilmes.modules.auth.service.AuthService;
import com.lucasm.lmsfilmes.modules.rating.controller.DashboardController;
import com.lucasm.lmsfilmes.modules.rating.dto.DashboardStatsDTO.Band;
import com.lucasm.lmsfilmes.modules.rating.dto.DashboardStatsDTO.Library;
import com.lucasm.lmsfilmes.modules.rating.service.DashboardService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class DashboardTest {
    private DashboardService stats;

    @BeforeEach void setup() {
        String url = System.getProperty("dashboard.test.url","jdbc:h2:mem:" + UUID.randomUUID() + ";DB_CLOSE_DELAY=-1");
        assertTrue(url.startsWith("jdbc:h2:mem:") || url.matches("jdbc:postgresql://127[.]0[.]0[.]1:[0-9]+/lms_dashboard_test"));
        var source = url.startsWith("jdbc:h2:") ? new DriverManagerDataSource(url) :
                new DriverManagerDataSource(url, "dashboard_test", System.getenv("PGPASSWORD"));
        var db = new NamedParameterJdbcTemplate(source);
        var auth = mock(AuthService.class);
        when(auth.getUserIdByIdentifier("lucas")).thenReturn(7L);
        when(auth.getUserIdByIdentifier("empty")).thenReturn(99L);
        when(auth.getUserIdByIdentifier("unknown")).thenReturn(null);
        stats = new DashboardService(db,auth);
        var sql = db.getJdbcTemplate();
        sql.execute("create table if not exists ratings_movies(user_id bigint,movie_id varchar(50),rating double precision,rewatch_count int,created_at timestamp)");
        sql.execute("create table if not exists ratings_series(user_id bigint,serie_id varchar(50),rating double precision,created_at timestamp)");
        sql.execute("create table if not exists watched_episodes(user_id varchar(50),watched_at timestamp)");
        sql.execute("create table if not exists watchlist_movies(user_id bigint,status varchar(30))");
        sql.execute("create table if not exists watchlist_series(user_id bigint,status varchar(30))");
        sql.execute("create table if not exists custom_lists(id bigint,user_id bigint)");
        sql.execute("create table if not exists custom_list_items(id bigint,custom_list_id bigint)");
        sql.execute("create table if not exists actor_lists(id bigint,user_id bigint)");
        sql.execute("create table if not exists actor_list_items(id bigint,actor_list_id bigint,actor_id varchar(50))");
        sql.execute("create table if not exists movies(movie_id varchar(50),title varchar(100),poster_path varchar(200))");
        sql.execute("create table if not exists series(serie_id varchar(50),title varchar(100),poster_path varchar(200))");
        if (sql.queryForObject("select count(*) from ratings_movies", Long.class)>0) return;
        sql.update("""
            insert into ratings_movies values
            (7,'42',9.5,2,'2025-01-01 00:00:00'),(7,'43',4.9,null,'2024-12-31 23:59:59'),
            (7,'44',null,5,'2023-01-01'),(8,'45',3,1,'2022-09-02')
            """);
        sql.update("insert into ratings_series values (7,'42',10,'2025-02-05'),(8,'52',8,'2025-03-02')");
        sql.update("insert into watched_episodes values ('7','2024-09-10'),('8','2025-01-20'),('7','2021-01-01')");
        sql.update("insert into watchlist_movies values (7,'PLAN_TO_WATCH'),(8,'PLAN_TO_WATCH')");
        sql.update("insert into watchlist_series values (7,'COMPLETED'),(7,'DROPPED'),(7,'WATCHING'),(7,null),(8,'COMPLETED')");
        sql.update("insert into custom_lists values (12,7),(13,7),(14,8)");
        sql.update("insert into custom_list_items values (1,12),(2,12),(3,14)");
        sql.update("insert into actor_lists values (12,7),(13,7),(14,8)");
        sql.update("insert into actor_list_items values (1,12,'7'),(2,13,'7'),(3,13,'8'),(4,14,'9')");
        sql.update("insert into movies values ('42','Filme','/filme.jpg')");
        sql.update("insert into series values ('42','Série','/serie.jpg')");
    }

    @Test void onlyRecordedEpisodesAndRatedTitlesOfThisAccountCount() {
        var s = stats.getUserStats("lucas", null);
        assertEquals(2,s.totalMoviesRated());
        assertEquals(4,s.totalMovies());
        assertEquals(1,s.totalSeries());
        assertEquals(2,s.totalEpisodesWatched());
        assertEquals(570,s.estimatedMinutesSpent());
        assertEquals(7.2,s.averageMovieRating());
        assertEquals(8.1,s.averageRating());
        assertEquals(List.of(new Band(4,1,0),new Band(9,1,0),new Band(10,0,1)),s.distribution());
        assertEquals(List.of(2025,2024,2021),s.years());
        assertEquals(new Library(3,1,4,5),s.library());
        assertEquals(3,s.recent().size());
        assertEquals("Série",s.recent().get(0).title());
        assertEquals("/filme.jpg",s.recent().get(1).posterPath());
        assertNull(s.recent().get(2).title());
    }

    @Test void selectedYearDoesNotInventProgressOrChangeCurrentLists() {
        var year = stats.getUserStats("lucas",2025);
        assertEquals(1,year.totalMoviesRated());
        assertEquals(1,year.totalSeries());
        assertEquals(0,year.totalEpisodesWatched());
        assertEquals(360,year.estimatedMinutesSpent());
        assertEquals(9.8,year.averageRating());
        var episodesOnly = stats.getUserStats("lucas",2021);
        assertEquals(45,episodesOnly.estimatedMinutesSpent());
        assertTrue(episodesOnly.distribution().isEmpty());
        assertEquals(year.library(),episodesOnly.library());
    }

    @Test void emptyHistoryHasNoFakeDefaultsAndUnknownAccountsFailClosed() {
        var empty = stats.getUserStats("empty",null);
        assertEquals(0,empty.estimatedMinutesSpent());
        assertTrue(empty.years().isEmpty());
        assertTrue(empty.recent().isEmpty());
        assertEquals(new Library(0,0,0,0),empty.library());
        assertThrows(ResourceNotFoundException.class,()->stats.getUserStats("unknown",null));
        assertEquals(400,new DashboardController(stats).getStats(null,1800).getStatusCode().value());
    }
}
