package com.lucasm.lmsfilmes;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.lucasm.lmsfilmes.core.exception.InputValidationException;
import com.lucasm.lmsfilmes.core.exception.ResourceNotFoundException;
import com.lucasm.lmsfilmes.core.exception.TmdbApiException;
import com.lucasm.lmsfilmes.modules.auth.service.AuthService;
import com.lucasm.lmsfilmes.modules.catalog.dto.SeriesDTO;
import com.lucasm.lmsfilmes.modules.catalog.dto.TmdbDTO;
import com.lucasm.lmsfilmes.modules.catalog.dto.TmdbPageDTO;
import com.lucasm.lmsfilmes.modules.catalog.service.MovieService;
import com.lucasm.lmsfilmes.modules.catalog.service.SerieService;
import com.lucasm.lmsfilmes.modules.rating.controller.RecommendationController;
import com.lucasm.lmsfilmes.modules.rating.dto.RecommendationPageDTO.Pick;
import com.lucasm.lmsfilmes.modules.rating.dto.RecommendationPageDTO.Reference;
import com.lucasm.lmsfilmes.modules.rating.repository.RecommendationLibrary;
import com.lucasm.lmsfilmes.modules.rating.service.RecommendationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.core.Authentication;

import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class RecommendationTest {
    private final MovieService movies = mock(MovieService.class);
    private final SerieService series = mock(SerieService.class);
    private final ObjectMapper mapper = new ObjectMapper();
    private final AuthService auth = mock(AuthService.class);
    private RecommendationLibrary library;
    private RecommendationService service;

    @BeforeEach void setup() {
        String url = System.getProperty("recommendations.test.url","jdbc:h2:mem:" + UUID.randomUUID() + ";DB_CLOSE_DELAY=-1");
        assertTrue(url.startsWith("jdbc:h2:mem:") || url.matches("jdbc:postgresql://127[.]0[.]0[.]1:[0-9]+/lms_recommendations_test"));
        var source = url.startsWith("jdbc:h2:") ? new DriverManagerDataSource(url) :
                new DriverManagerDataSource(url, "recommendations_test", System.getenv("PGPASSWORD"));
        when(auth.getUserIdByIdentifier("lucas")).thenReturn(7L);
        when(auth.getUserIdByIdentifier("other")).thenReturn(8L);
        when(auth.getUserIdByIdentifier("unknown")).thenReturn(null);
        library = new RecommendationLibrary(new NamedParameterJdbcTemplate(source));
        service = new RecommendationService(auth, library, movies, series, Runnable::run);
        var sql = new JdbcTemplate(source);
        for (String name : List.of("movies","series")) {
            String id = name.equals("movies") ? "movie_id" : "serie_id";
            sql.execute("create table if not exists " + name + "(" + id + " varchar primary key, title varchar)");
            sql.execute("create table if not exists ratings_" + name + "(user_id bigint, " + id + " varchar, rating double precision, rewatch_count int, created_at timestamp)");
            sql.execute("create table if not exists favorite_" + name + "(user_id bigint, " + id + " varchar, is_favorite boolean)");
            sql.execute("create table if not exists watchlist_" + name + "(user_id bigint, " + id + " varchar, status varchar)");
        }
        sql.execute("create table if not exists ratings_seasons(user_id bigint,serie_id varchar)");
        sql.execute("create table if not exists ratings_episodes(user_id bigint,serie_id varchar)");
        sql.execute("create table if not exists watched_episodes(user_id varchar,serie_id varchar)");
        if (sql.queryForObject("select count(*) from movies", Long.class)>0) return;
        sql.update("insert into movies values ('1','Meu filme'), ('2','Favorito')");
        sql.update("insert into series values ('1','Minha série')");
        sql.update("""
                insert into ratings_movies values
                    (7,'1',10,1,'2024-01-02'),(7,'3',9,1,'2024-01-01'),(7,'4',7,null,'2025-01-01'),
                    (7,'5',6.9,0,'2024-01-01'),(7,'6',0,0,null),(7,'bad',10,null,null),
                    (8,'101',10,0,null)
                """);
        sql.update("insert into favorite_movies values (7,'1',true),(7,'2',true),(7,'5',true),(7,'7',false)");
        sql.update("insert into watchlist_movies values (7,'10','PLAN_TO_WATCH'),(8,'100','PLAN_TO_WATCH')");
        sql.update("insert into favorite_series values (7,'1',true),(8,'102',false)");
        sql.update("insert into ratings_series values (7,'3',5,0,null)");
        sql.update("insert into watchlist_series values (7,'4','COMPLETED'),(7,'5','DROPPED')");
        sql.update("insert into ratings_seasons values (7,'6')");
        sql.update("insert into ratings_episodes values (7,'7')");
        sql.update("insert into watched_episodes values ('7','8'),('8','9')");
    }

    private <T> TmdbPageDTO<T> page(Class<T> type, Integer... ids) {
        var rows = Arrays.stream(ids).map(id -> {
            String date = id==110 ? "2099-01-01" : id==111 ? "2024-02-31" : id==112 ? "" : "2023-05-01";
            return mapper.convertValue(Map.of("id",id,"title","Filme "+id,"name","Série "+id,
                    "release_date",date,"first_air_date",date,"vote_average",8,"vote_count",220,
                    "genre_ids",List.of(28),"poster_path","/art.jpg"),type);
        }).toList();
        return new TmdbPageDTO<>(1,rows,1,rows.size());
    }

    @Test void recommendationsUseDistinctPositiveSignalsAndOmitKnownTitles() {
        when(movies.getMovieRecommendations("1")).thenReturn(page(TmdbDTO.class,100,6,10,2,7,110,111,112));
        when(movies.getMovieRecommendations("2")).thenReturn(page(TmdbDTO.class,101,100,5));
        when(movies.getMovieRecommendations("3")).thenReturn(page(TmdbDTO.class,102,102));
        var principal = mock(Authentication.class);
        when(principal.getName()).thenReturn("lucas");
        var response = new RecommendationController(service).getRecommendations(principal,"movie","1");
        assertEquals("no-store",response.getHeaders().getCacheControl());
        var data = response.getBody();
        assertNotNull(data);
        assertFalse(data.popular());
        assertFalse(data.partial());
        assertEquals(2,data.nextPage());
        assertEquals(List.of(1L,2L,3L),data.references().stream().map(Reference::id).toList());
        assertEquals(new Reference(1,"Meu filme",10.0,true),data.references().getFirst());
        assertNull(data.references().get(1).rating());
        assertEquals(List.of(100L,101L,102L,7L),data.items().stream().map(Pick::id).toList());
        assertEquals(List.of(1L,2L),data.items().getFirst().referenceIds());
        assertEquals(List.of(28),data.items().getFirst().genreIds());
        verify(movies,times(3)).getMovieRecommendations(anyString());
        verifyNoInteractions(series);

        when(movies.getMovieRecommendations("4")).thenReturn(page(TmdbDTO.class,103));
        var more=service.select("lucas","movie",2);
        assertNull(more.nextPage());
        assertEquals(4,more.references().getFirst().id());
        assertEquals(103,more.items().getFirst().id());
        assertTrue(service.select("lucas","movie",3).items().isEmpty());
        verify(movies,never()).getPopularMovies(anyInt());
    }

    @Test void excludesSeriesWithLifeOsProgressAndRatingsAtAnyLevel() {
        when(series.getSeriesRecommendations("1")).thenReturn(page(SeriesDTO.class,1,3,4,5,6,7,8,9,10,110));
        var data=service.select("lucas","serie",1);
        assertEquals("Minha série",data.references().getFirst().title());
        assertEquals(List.of(9L,10L),data.items().stream().map(Pick::id).toList());
        assertEquals("Série 9",data.items().getFirst().title());
        verifyNoInteractions(movies);
    }

    @Test void noSourcesShowsExplicitPopularSelectionAndRespectsOtherAccount() {
        when(series.getPopularSeries(1)).thenReturn(page(SeriesDTO.class,1,8,9,110));
        var data=service.select("other","serie",1);
        assertTrue(data.popular());
        assertTrue(data.references().isEmpty());
        assertEquals(List.of(1L,8L),data.items().stream().map(Pick::id).toList());
        assertTrue(data.items().getFirst().referenceIds().isEmpty());
        verify(series,never()).getSeriesRecommendations(anyString());
    }

    @Test void keepsPartialResultsAndReportsTotalFailure() {
        when(movies.getMovieRecommendations("1")).thenReturn(page(TmdbDTO.class,17));
        when(movies.getMovieRecommendations("2")).thenThrow(new TmdbApiException("offline"));
        when(movies.getMovieRecommendations("3")).thenReturn(page(TmdbDTO.class));
        var data=service.select("lucas","movie",1);
        assertEquals(17,data.items().getFirst().id());
        assertTrue(data.partial());
        when(series.getSeriesRecommendations("1")).thenThrow(new TmdbApiException("offline"));
        assertThrows(TmdbApiException.class,()->service.select("lucas","serie",1));
    }

    @Test void sourcesRunInParallelAndEmptyFallbackDoesNotEraseTheOthers() {
        var together = new CyclicBarrier(3);
        when(movies.getMovieRecommendations(anyString())).thenAnswer(request -> {
            together.await(3,TimeUnit.SECONDS);
            String id = request.getArgument(0);
            return id.equals("2") ? page(TmdbDTO.class) : page(TmdbDTO.class,100+Integer.parseInt(id));
        });
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            var concurrent = new RecommendationService(auth,library,movies,series,pool);
            var result = concurrent.select("lucas","movie",1);
            assertTrue(result.partial());
            assertEquals(List.of(101L,103L),result.items().stream().map(Pick::id).toList());
        }
    }

    @Test void rejectsInvalidRequestsBeforeCatalogAccess() {
        var controller=new RecommendationController(service);
        var auth=mock(Authentication.class);
        assertThrows(InputValidationException.class,()->controller.getRecommendations(auth,"movie","abc"));
        assertThrows(InputValidationException.class,()->service.select("lucas","video",1));
        assertThrows(InputValidationException.class,()->service.select("lucas","movie",9));
        assertThrows(InputValidationException.class,()->service.select("lucas","serie",0));
        assertThrows(ResourceNotFoundException.class,()->service.select("unknown","movie",1));
        verifyNoInteractions(movies,series);
    }
}
