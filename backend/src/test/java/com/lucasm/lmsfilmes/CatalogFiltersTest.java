package com.lucasm.lmsfilmes;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.lucasm.lmsfilmes.modules.catalog.controller.MovieController;
import com.lucasm.lmsfilmes.modules.catalog.controller.SerieController;
import com.lucasm.lmsfilmes.modules.catalog.service.MovieService;
import com.lucasm.lmsfilmes.modules.catalog.service.SerieService;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.reactive.function.client.ClientResponse;
import org.springframework.web.reactive.function.client.WebClient;
import reactor.core.publisher.Mono;

import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class CatalogFiltersTest {
    private final List<String> requests = new ArrayList<>();
    private final WebClient client = WebClient.builder().exchangeFunction(request -> {
        requests.add(request.url().toString());
        return Mono.just(ClientResponse.create(HttpStatus.OK)
                .header("Content-Type", "application/json")
                .body("""
                        {"page":2,"total_pages":10,"results":[{"id":42,"genre_ids":[18],"vote_average":8.1}]}
                        """)
                .build());
    }).build();
    private final MovieController movies = new MovieController(new MovieService(client, new ObjectMapper(), null));
    private final SerieController series = new SerieController(new SerieService(client, new ObjectMapper(), null));

    @Test
    void genresAndScoresAreSentBeforePagination() {
        var result = movies.discover(2, 18, 7, false).getBody();
        assertNotNull(result);
        assertEquals(10, result.total_pages());
        assertEquals(List.of(18), result.results().get(0).genre_ids());
        assertTrue(requests.get(0).contains("/discover/movie?"));
        assertTrue(requests.get(0).contains("page=2"));
        assertTrue(requests.get(0).contains("with_genres=18"));
        assertTrue(requests.get(0).contains("vote_average.gte=7"));
        assertTrue(requests.get(0).contains("language=pt-BR"));

        var tv = series.discover(2, 18, 0, true).getBody();
        assertNotNull(tv);
        assertEquals(List.of(18), tv.results().get(0).genre_ids());
        assertTrue(requests.get(1).contains("/discover/tv?"));
        assertTrue(requests.get(1).contains("sort_by=vote_average.desc"));
        assertFalse(requests.get(1).contains("vote_average.gte"));
    }

    @Test
    void invalidFiltersDoNotTriggerRequests() {
        assertEquals(HttpStatus.BAD_REQUEST, movies.discover(501,18,7,false).getStatusCode());
        assertEquals(HttpStatus.BAD_REQUEST, series.discover(1,-1,7,false).getStatusCode());
        assertEquals(HttpStatus.BAD_REQUEST, movies.discover(1,18,11,false).getStatusCode());
        assertTrue(requests.isEmpty());
    }
}
