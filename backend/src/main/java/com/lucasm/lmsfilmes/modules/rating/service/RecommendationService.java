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
import com.lucasm.lmsfilmes.modules.rating.dto.RecommendationPageDTO.Reference;
import com.lucasm.lmsfilmes.modules.rating.dto.RecommendationSettings;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.*;
import java.util.concurrent.*;

@Service
public class RecommendationService {
    private static final int PER_PAGE = 6;
    private static final int MAX_PAGES = 8;

    private final AuthService auth;
    private final RecommendationLibrary library;
    private final MovieService movies;
    private final SerieService series;
    private final Executor executor;
    private final RecommendationPreferences preferences;
    private final Semaphore slots = new Semaphore(12);

    public RecommendationService(AuthService auth, RecommendationLibrary library, MovieService movies,
                                 SerieService series, RecommendationPreferences preferences,
                                 @Qualifier("taskExecutor") Executor executor) {
        this.auth = auth;
        this.library = library;
        this.movies = movies;
        this.series = series;
        this.executor = executor;
        this.preferences = preferences;
    }

    // A consulta à biblioteca termina antes de esperar pelo catálogo. Nenhuma transação fica aberta.
    public RecommendationPageDTO select(String email, String type, int page) {
        return select(email, type, page, 0);
    }

    public RecommendationPageDTO select(String email, String type, int page, int seed) {
        seed = Math.floorMod(seed, Integer.MAX_VALUE);
        if (!("movie".equals(type) || "serie".equals(type)) || page < 1 || page > MAX_PAGES) {
            throw new InputValidationException("Confira o tipo e a página da seleção.");
        }
        Long uid = auth.getUserIdByIdentifier(email);
        if (uid == null) throw new ResourceNotFoundException("Conta não encontrada");
        boolean movie = type.equals("movie");
        var personal = preferences.read(uid, type);
        // As exclusões do perfil têm prioridade sem apagar preferências do Para você.
        var levels = new HashMap<>(personal.genres());
        preferences.profile(uid).hiddenGenres().forEach(id -> levels.put(id, "never"));
        var settings = new RecommendationSettings(levels, personal.feedback());
        var ranked = mix(library.references(uid, movie, PER_PAGE * MAX_PAGES, seed),settings,seed);
        int size = ranked.size() >= PER_PAGE ? PER_PAGE : 3;
        var preferred = settings.genres().entrySet().stream().filter(e -> "more".equals(e.getValue()))
                .map(Map.Entry::getKey).sorted().toList();
        int start = Math.min((page - 1) * size, ranked.size());
        int end = Math.min(start + size, ranked.size());
        var refs = ranked.subList(start, end);
        if (page > 1 && refs.isEmpty() && page > preferred.size()) {
            return new RecommendationPageDTO(List.of(), List.of(), null, false, false, null);
        }
        boolean hasNext = page < MAX_PAGES && (end < ranked.size() || page < preferred.size());
        boolean popular = refs.isEmpty() && preferred.isEmpty();
        List<Long> ids = new ArrayList<>(refs.stream().map(Reference::id).toList());
        // As chaves negativas representam descoberta por gênero. Zero representa os populares.
        if (!preferred.isEmpty()) ids.add(-preferred.get((page-1) % preferred.size()).longValue());
        else if (popular || (page==1 && refs.size()<3)) ids.add(0L);
        Long low = library.lowRating(uid,movie,page);
        boolean compare = low != null && !ids.contains(low);
        if (compare) ids.add(low);
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
        int catalogPage = preferred.isEmpty() ? page : 1 + (page - 1) / preferred.size();
        var batches = load(movie, ids, catalogPage, deadline);
        Set<Long> similarToLow = new HashSet<>();
        if (compare) {
            ids.remove(low);
            var negative = batches.remove(low);
            if (negative!=null) negative.forEach(t -> similarToLow.add(t.id));
        }
        if (batches.isEmpty()) throw new TmdbApiException("Sugestões indisponíveis.");

        LocalDate today = LocalDate.now(ZoneId.of("America/Sao_Paulo"));
        // Só amplia a rodada quando faltam alternativas. A consulta opcional
        // compartilha o prazo original e não bloqueia a seleção por mais de 800 ms.
        if (preferred.isEmpty() && !ids.contains(0L) && concentrated(batches.values(), today, settings)) {
            long limit = Math.min(deadline, System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(800));
            if (limit > System.nanoTime()) batches.putAll(load(movie, List.of(0L), page, limit));
        }
        Map<Long, Candidate> candidates = new HashMap<>();
        batches.forEach((source, titles) -> {
            for (int pos = 0; pos < titles.size(); pos++) {
                var item = titles.get(pos);
                if (!item.released(today) || blocked(item.genres, settings)) continue;
                var candidate = candidates.computeIfAbsent(item.id, k -> new Candidate(item));
                candidate.add(source, pos);
                candidate.penalized = similarToLow.contains(item.id);
            }
        });
        settings.feedback().stream().filter(f -> "less".equals(f.choice()))
                .forEach(f -> candidates.remove(f.id()));
        library.known(uid, movie, candidates.keySet()).forEach(candidates::remove);
        var items = candidates.values().stream()
                .sorted(Comparator.comparingDouble(Candidate::score).reversed().thenComparingLong(c -> c.item.id))
                .map(Candidate::pick).toList();
        // O catálogo também pode devolver uma lista vazia durante uma falha temporária.
        boolean partial = !batches.keySet().containsAll(ids) ||
                (!items.isEmpty() && batches.values().stream().anyMatch(List::isEmpty));
        return new RecommendationPageDTO(refs, items, hasNext ? page + 1 : null, popular,
                partial, page == 1 ? personal : null);
    }

    private static boolean blocked(List<Integer> genres, RecommendationSettings settings) {
        return genres != null && genres.stream().anyMatch(g -> g != null && "never".equals(settings.genres().get(g)));
    }

    private static boolean concentrated(Collection<List<Title>> batches, LocalDate today,
                                        RecommendationSettings settings) {
        var unique = new HashSet<Long>();
        var counts = new HashMap<Integer, Integer>();
        int available = 0;
        for (var batch : batches) {
            for (var item : batch) {
                if (!item.released(today) || !unique.add(item.id) || blocked(item.genres, settings)) continue;
                available++;
                if (item.genres != null) item.genres.forEach(g -> counts.merge(g, 1, Integer::sum));
            }
        }
        if (available == 0) return !unique.isEmpty();
        return available >= 12 && !counts.isEmpty() && Collections.max(counts.values()) * 3 >= available * 2;
    }

    // Intercala o topo, o meio e o restante da amostra. Reserva no máximo uma indicação
    // explícita por rodada enquanto houver outras referências.
    private static List<Reference> mix(List<Reference> ranked, RecommendationSettings settings, int seed) {
        var requested = new LinkedHashMap<Long,Reference>();
        var ignored = new HashSet<Long>();
        for (var f : settings.feedback()) {
            if (f.choice().equals("more") && !blocked(f.genreIds(), settings)) requested.put(f.id(), new Reference(f.id(),f.title(),null,false));
            else ignored.add(f.id());
        }
        var regular = new ArrayList<>(ranked.stream().filter(r -> !ignored.contains(r.id()) && !requested.containsKey(r.id())).toList());
        // Mantém a mesma amostra durante a rolagem e alterna as posições de partida entre visitas.
        Collections.rotate(regular, -seed);
        var explicit = new ArrayList<>(requested.values());
        Collections.rotate(explicit, -seed);
        var result = new ArrayList<Reference>();
        var manual = explicit.iterator();
        int stride = regular.size() < 6 ? 1 : (regular.size()+2)/3;
        for (int i=0; i<stride; i++) {
            for (int j=i; j<regular.size(); j+=stride) {
                if (result.size()%PER_PAGE==0 && manual.hasNext()) result.add(manual.next());
                result.add(regular.get(j));
            }
        }
        manual.forEachRemaining(result::add);
        return result.subList(0, Math.min(result.size(), PER_PAGE*MAX_PAGES));
    }

    // Mesmo prazo para a rodada inteira. Se uma fonte atrasar, aproveita as demais.
    private Map<Long, List<Title>> load(boolean movie, List<Long> sources, int page, long deadline) {
        var pending = new LinkedHashMap<Long, FutureTask<List<Title>>>();
        var results = new LinkedHashMap<Long, List<Title>>();
        try {
            for (long source : sources) {
                var task = new FutureTask<List<Title>>(() -> {
                    if (!slots.tryAcquire()) return null;
                    try {
                        return fetch(movie, source, page);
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
        return results;
    }

    private List<Title> fetch(boolean movie, long source, int round) {
        if (source<0) {
            int genre = Math.toIntExact(-source);
            return movie ? results(movies.discover(round,genre,0,false)).stream().map(Title::from).toList()
                    : results(series.discover(round,genre,0,false)).stream().map(Title::from).toList();
        }
        if (movie) {
            var page = source == 0 ? movies.getPopularMovies(round) : movies.getMovieRecommendations(Long.toString(source));
            return results(page).stream().map(Title::from).toList();
        }
        var page = source == 0 ? series.getPopularSeries(round) : series.getSeriesRecommendations(Long.toString(source));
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
        boolean penalized;

        Candidate(Title item) {
            this.item = item;
        }

        void add(long source, int position) {
            if (source > 0) sources.add(source);
            bestPosition = Math.min(bestPosition, position);
        }

        double score() {
            // Várias referências em comum dão um bônus único para evitar concentração.
            // A média de poucos votos fica mais próxima de 6 até haver mais avaliações.
            double votes = Math.max(0, item.votes);
            double quality = (item.average * votes + 600) / (votes + 100);
            return quality + (sources.isEmpty() ? 0 : 1.0) + (sources.size()>1 ? 0.4 : 0)
                    - 0.08 * bestPosition - (penalized ? 2.5 : 0);
        }

        Pick pick() {
            return new Pick(item.id, item.title, item.poster, item.backdrop, item.date, item.average,
                    item.genres == null ? List.of() : item.genres, List.copyOf(sources));
        }
    }
}
