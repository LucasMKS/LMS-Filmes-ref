package com.lucasm.lmsfilmes.modules.catalog.service;

import com.lucasm.lmsfilmes.core.exception.ResourceNotFoundException;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Function;
import java.util.regex.Pattern;

public record CatalogBatch<T>(Map<String,T> items, Set<String> failed) {
    private static final Pattern ID = Pattern.compile("[1-9][0-9]{0,9}");
    private static final int CONCURRENCY = 8;

    public static boolean accepts(List<String> ids, int limit) {
        return ids != null && !ids.isEmpty() && ids.size() <= limit
                && ids.stream().allMatch(id -> id != null && ID.matcher(id).matches());
    }

    public <R> CatalogBatch<R> map(Function<T,R> project) {
        Map<String,R> cards = new java.util.HashMap<>();
        items.forEach((id, item) -> cards.put(id, project.apply(item)));
        return new CatalogBatch<>(cards, failed);
    }

    // Um 404 indica ausência. Falhas temporárias não autorizam trocar o tipo do título.
    public static <T> CatalogBatch<T> load(List<String> ids, Function<String,T> lookup) {
        Set<String> failed = ConcurrentHashMap.newKeySet();
        Map<String,T> items = Flux.fromIterable(ids).distinct()
                .flatMap(id -> Mono.fromCallable(() -> lookup.apply(id))
                        .subscribeOn(Schedulers.boundedElastic())
                        .map(value -> Map.entry(id, value))
                        .onErrorResume(error -> {
                            if (!(error instanceof ResourceNotFoundException)) failed.add(id);
                            return Mono.empty();
                        }), CONCURRENCY)
                .collectMap(Map.Entry::getKey, Map.Entry::getValue)
                .block();
        return new CatalogBatch<>(items, failed);
    }
}
