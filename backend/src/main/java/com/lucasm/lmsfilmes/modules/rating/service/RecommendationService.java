package com.lucasm.lmsfilmes.modules.rating.service;

import com.lucasm.lmsfilmes.core.exception.InputValidationException;
import com.lucasm.lmsfilmes.core.exception.ResourceNotFoundException;
import com.lucasm.lmsfilmes.core.exception.TmdbApiException;
import com.lucasm.lmsfilmes.modules.auth.service.AuthService;
import com.lucasm.lmsfilmes.modules.catalog.dto.SeriesDTO;
import com.lucasm.lmsfilmes.modules.catalog.dto.TmdbDTO;
import com.lucasm.lmsfilmes.modules.catalog.dto.TmdbPageDTO;
import com.lucasm.lmsfilmes.modules.catalog.service.MovieService;
import com.lucasm.lmsfilmes.modules.catalog.service.SerieService;
import com.lucasm.lmsfilmes.modules.rating.dto.RecommendationPageDTO;
import com.lucasm.lmsfilmes.modules.rating.dto.RecommendationPageDTO.Pick;
import com.lucasm.lmsfilmes.modules.rating.repository.RecommendationLibrary;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.*;
import java.util.concurrent.*;

@Service
public class RecommendationService {
    private static final int PER_PAGE = 3;
    private static final int MAX_PAGES = 8;

    private final AuthService auth;
    private final RecommendationLibrary library;
    private final MovieService movies;
    private final SerieService series;
    private final Executor executor;
    private final Semaphore slots = new Semaphore(12);

    public RecommendationService(AuthService auth, RecommendationLibrary library, MovieService movies,
                                 SerieService series, @Qualifier("taskExecutor") Executor executor) {
        this.auth = auth;
        this.library = library;
        this.movies = movies;
        this.series = series;
        this.executor = executor;
    }

    // A consulta à biblioteca termina antes de esperar pelo catálogo. Nenhuma transação fica aberta.
    public RecommendationPageDTO select(String email, String type, int page) {
        if (!("movie".equals(type) || "serie".equals(type)) || page < 1 || page > MAX_PAGES) {
            throw new InputValidationException("Confira o tipo e a página da seleção.");
        }
        Long uid = auth.getUserIdByIdentifier(email);
        if (uid == null) throw new ResourceNotFoundException("Conta não encontrada");
        boolean movie = type.equals("movie");
        var ranked = library.references(uid, movie, PER_PAGE * MAX_PAGES);
        int start = (page - 1) * PER_PAGE;
        if (page > 1 && start >= ranked.size()) {
            return new RecommendationPageDTO(List.of(), List.of(), null, false, false);
        }
        int end = Math.min(start + PER_PAGE, ranked.size());
        var refs = ranked.subList(start, end);
        boolean popular = refs.isEmpty();
        List<Long> ids = popular ? List.of(0L) : refs.stream().map(r -> r.id()).toList();
        var batches = load(movie, ids);

        LocalDate today = LocalDate.now(ZoneId.of("America/Sao_Paulo"));
        Map<Long, Candidate> candidates = new HashMap<>();
        batches.forEach((source, titles) -> {
            for (int pos = 0; pos < titles.size(); pos++) {
                var item = titles.get(pos);
                if (!item.released(today)) continue;
                var candidate = candidates.computeIfAbsent(item.id, k -> new Candidate(item));
                candidate.add(source, pos);
            }
        });
        library.known(uid, movie, candidates.keySet()).forEach(candidates::remove);
        var items = candidates.values().stream()
                .sorted(Comparator.comparingDouble(Candidate::score).reversed().thenComparingLong(c -> c.item.id))
                .map(Candidate::pick).toList();
        // O catálogo também pode devolver uma lista vazia durante uma falha temporária.
        boolean partial = batches.size() < ids.size() ||
                (!items.isEmpty() && batches.values().stream().anyMatch(List::isEmpty));
        return new RecommendationPageDTO(refs, items, end < ranked.size() ? page + 1 : null, popular, partial);
    }

    // Mesmo prazo para a rodada inteira. Se uma fonte atrasar, aproveita as demais.
    private Map<Long, List<Title>> load(boolean movie, List<Long> sources) {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
        var pending = new LinkedHashMap<Long, FutureTask<List<Title>>>();
        var results = new LinkedHashMap<Long, List<Title>>();
        try {
            for (long source : sources) {
                var task = new FutureTask<List<Title>>(() -> {
                    if (!slots.tryAcquire()) return null;
                    try {
                        return fetch(movie, source);
                    } finally {
                        slots.release();
                    }
                });
                pending.put(source, task);
                executor.execute(task);
            }
            for (var entry : pending.entrySet()) {
                try {
                    var list = entry.getValue().get(Math.max(0L, deadline - System.nanoTime()), TimeUnit.NANOSECONDS);
                    if (list != null) results.put(entry.getKey(), list);
                } catch (TimeoutException | ExecutionException ignored) {
                    // As outras consultas ainda podem produzir sugestões.
                }
            }
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new TmdbApiException("Seleção interrompida.");
        } finally {
            pending.values().forEach(task -> task.cancel(true));
        }
        if (results.isEmpty()) throw new TmdbApiException("Sugestões indisponíveis.");
        return results;
    }

    private List<Title> fetch(boolean movie, long source) {
        if (movie) {
            var page = source == 0 ? movies.getPopularMovies(1) : movies.getMovieRecommendations(Long.toString(source));
            return results(page).stream().map(Title::from).toList();
        }
        var page = source == 0 ? series.getPopularSeries(1) : series.getSeriesRecommendations(Long.toString(source));
        return results(page).stream().map(Title::from).toList();
    }

    private static <T> List<T> results(TmdbPageDTO<T> page) {
        if (page == null || page.results() == null) throw new TmdbApiException("Catálogo indisponível.");
        return page.results().stream().filter(Objects::nonNull).limit(20).toList();
    }

    private record Title(long id, String title, String poster, String backdrop, String date,
                         double average, int votes, List<Integer> genres) {
        static Title from(TmdbDTO movie) {
            return new Title(movie.id() == null ? 0 : movie.id(), movie.title(), movie.poster_path(),
                    movie.backdrop_path(), movie.release_date(), movie.vote_average(), movie.vote_count(), movie.genre_ids());
        }

        static Title from(SeriesDTO serie) {
            return new Title(serie.id() == null ? 0 : serie.id(), serie.name(), serie.poster_path(),
                    serie.backdrop_path(), serie.first_air_date(), serie.vote_average(), serie.vote_count(), serie.genre_ids());
        }

        boolean released(LocalDate today) {
            if (id <= 0 || title == null || title.isBlank() || date == null) return false;
            try {
                return !LocalDate.parse(date).isAfter(today);
            } catch (DateTimeParseException ignored) {
                return false;
            }
        }
    }

    private static final class Candidate {
        final Title item;
        final Set<Long> sources = new LinkedHashSet<>();
        int bestPosition = Integer.MAX_VALUE;

        Candidate(Title item) {
            this.item = item;
        }

        void add(long source, int position) {
            if (source != 0) sources.add(source);
            bestPosition = Math.min(bestPosition, position);
        }

        double score() {
            // Sinais em comum pesam mais que uma pequena diferença de nota.
            // A média de poucos votos fica mais próxima de 6 até haver mais avaliações.
            double votes = Math.max(0, item.votes);
            double quality = (item.average * votes + 600) / (votes + 100);
            return quality + 1.5 * sources.size() - 0.08 * bestPosition;
        }

        Pick pick() {
            return new Pick(item.id, item.title, item.poster, item.backdrop, item.date, item.average,
                    item.genres == null ? List.of() : item.genres, List.copyOf(sources));
        }
    }
}
