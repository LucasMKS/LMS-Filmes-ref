package com.lucasm.lmsfilmes;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.lucasm.lmsfilmes.core.exception.ResourceNotFoundException;
import com.lucasm.lmsfilmes.modules.catalog.controller.MovieController;
import com.lucasm.lmsfilmes.modules.catalog.controller.SerieController;
import com.lucasm.lmsfilmes.modules.catalog.dto.*;
import com.lucasm.lmsfilmes.modules.catalog.service.*;
import org.junit.jupiter.api.Test;

import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;

import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class CatalogBatchTest {
    private final ObjectMapper json = new ObjectMapper();

    @Test void cardsIncludeGenresFromDetailsOrCatalog() throws Exception {
        var movie = json.readValue("{\"id\":1,\"genres\":[{\"id\":16}]}",TmdbDTO.class);
        var serie = json.readValue("{\"id\":2,\"genre_ids\":[18,10765]}",SeriesDTO.class);
        assertEquals(List.of(16),CatalogCard.movie(movie).genre_ids());
        assertEquals(List.of(18,10765),CatalogCard.serie(serie).genre_ids());
    }

    @Test void lookupOnceAndReportOnlyTransientFailures() {
        AtomicInteger calls = new AtomicInteger();
        var result = CatalogBatch.load(List.of("1","2","3","1"), id -> {
            calls.incrementAndGet();
            if (id.equals("2")) throw new ResourceNotFoundException("ausente");
            if (id.equals("3")) throw new IllegalStateException("indisponível");
            return "ok";
        });
        assertEquals(3, calls.get());
        assertEquals(Map.of("1","ok"), result.items());
        assertEquals(Set.of("3"), result.failed());
        assertEquals(result.failed(), result.map(String::length).failed());
    }

    @Test void validateIdsBeforeLoading() {
        var movies = new MovieController(null);
        var series = new SerieController(null);
        for (var ids : List.of(List.<String>of(), List.of("0"), List.of("a"), List.of("1","-3"),
                Collections.nCopies(41,"1"))) {
            assertEquals(400, movies.getCards(ids).getStatusCode().value());
            assertEquals(400, series.getCards(ids).getStatusCode().value());
        }
        assertTrue(CatalogBatch.accepts(Collections.nCopies(40, "42"),40));
        assertTrue(CatalogBatch.accepts(Collections.nCopies(250, "42"),250));
    }

    @Test void cardsKeepDisplayFieldsButOmitHeavyDetails() throws Exception {
        var movie = json.readValue("""
                {"id":7,"title":"Lua","vote_average":7.5,"poster_path":"/a","release_date":"2025-01-01",
                 "overview":"Sinopse","production_companies":[{"name":"Estúdio"}]}
                """, TmdbDTO.class);
        var serie = json.readValue("""
                {"id":7,"name":"Mar","vote_average":8,"backdrop_path":"/b","first_air_date":"2024-01-01",
                 "overview":"Sinopse","seasons":[{"season_number":1}]}
                """, SeriesDTO.class);
        var film = json.valueToTree(CatalogCard.movie(movie));
        var show = json.valueToTree(CatalogCard.serie(serie));
        assertEquals("Lua",film.path("title").asText());
        assertEquals(7.5,film.path("vote_average").asDouble());
        assertEquals("Mar",show.path("name").asText());
        assertEquals("/b",show.path("backdrop_path").asText());
        assertFalse(film.has("overview") || film.has("production_companies"));
        assertFalse(show.has("overview") || show.has("seasons"));
    }

    @Test void compactViewIsOptInAndLegacyMapStillWorks() throws Exception {
        var movies = mock(MovieService.class);
        var series = mock(SerieService.class);
        var ids = List.of("7","8");
        var film = json.readValue("""
                {"id":7,"title":"Lua","overview":"Sinopse","vote_average":7}
                """, TmdbDTO.class);
        var show = json.readValue("""
                {"id":7,"name":"Mar","overview":"Sinopse","vote_average":8}
                """, SeriesDTO.class);
        when(movies.getMoviesBatch(ids)).thenReturn(new CatalogBatch<>(Map.of("7",film),Set.of("8")));
        when(series.getSeriesBatch(ids)).thenReturn(new CatalogBatch<>(Map.of("7",show),Set.of("8")));
        var mvc = MockMvcBuilders.standaloneSetup(new MovieController(movies),new SerieController(series)).build();
        for (String route : List.of("/movies/batch","/series/batch")) {
            mvc.perform(get(route).param("ids","7,8")).andExpect(status().isOk())
                    .andExpect(jsonPath("$.7.overview").value("Sinopse"));
            mvc.perform(get(route).param("ids","7,8").param("view","card")).andExpect(status().isOk())
                    .andExpect(jsonPath("$.items.7.id").value(7))
                    .andExpect(jsonPath("$.items.7.overview").doesNotExist())
                    .andExpect(jsonPath("$.failed[0]").value("8"));
        }
    }
}
