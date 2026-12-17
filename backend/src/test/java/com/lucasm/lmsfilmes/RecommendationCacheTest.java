package com.lucasm.lmsfilmes;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.lucasm.lmsfilmes.modules.catalog.service.MovieService;
import com.lucasm.lmsfilmes.modules.catalog.service.SerieService;
import org.junit.jupiter.api.Test;
import org.springframework.cache.annotation.EnableCaching;
import org.springframework.cache.concurrent.ConcurrentMapCacheManager;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.http.HttpStatus;
import org.springframework.web.reactive.function.client.ClientResponse;
import org.springframework.web.reactive.function.client.WebClient;
import reactor.core.publisher.Mono;

import java.util.HashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;

class RecommendationCacheTest {
    @EnableCaching
    static class CacheConfig {}

    @Test void emptyResponsesCanRecoverAndSuccessfulResponsesAreReused() {
        Map<String,Integer> reads = new HashMap<>();
        var client = WebClient.builder().exchangeFunction(request -> {
            int call = reads.merge(request.url().getPath(),1,Integer::sum);
            String body = call == 1 ? "{\"results\":[]}" : "{\"results\":[{\"id\":42}]}";
            return Mono.just(ClientResponse.create(HttpStatus.OK)
                    .header("Content-Type","application/json").body(body).build());
        }).build();

        try (var context = new AnnotationConfigApplicationContext()) {
            context.register(CacheConfig.class);
            context.registerBean(ConcurrentMapCacheManager.class, () -> new ConcurrentMapCacheManager());
            context.registerBean(MovieService.class, () -> new MovieService(client,new ObjectMapper(),null));
            context.registerBean(SerieService.class, () -> new SerieService(client,new ObjectMapper(),null));
            context.refresh();
            var movies = context.getBean(MovieService.class);
            var series = context.getBean(SerieService.class);
            for (int expected : new int[]{0,1,1}) {
                assertEquals(expected,movies.getMovieRecommendations("9").results().size());
                assertEquals(expected,series.getSeriesRecommendations("9").results().size());
                assertEquals(expected,movies.getPopularMovies(1).results().size());
                assertEquals(expected,series.getPopularSeries(1).results().size());
            }
            assertEquals(4,reads.size());
            reads.values().forEach(n -> assertEquals(2,n));
        }
    }
}
