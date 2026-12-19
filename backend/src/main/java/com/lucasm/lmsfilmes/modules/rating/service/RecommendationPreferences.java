package com.lucasm.lmsfilmes.modules.rating.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.lucasm.lmsfilmes.core.exception.InputValidationException;
import com.lucasm.lmsfilmes.core.exception.ResourceNotFoundException;
import com.lucasm.lmsfilmes.modules.auth.service.AuthService;
import com.lucasm.lmsfilmes.modules.rating.dto.ProfileSettings;
import com.lucasm.lmsfilmes.modules.rating.dto.RecommendationSettings;
import com.lucasm.lmsfilmes.modules.rating.dto.RecommendationSettings.Reaction;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.function.UnaryOperator;

@Service
@RequiredArgsConstructor
public class RecommendationPreferences {
    private static final Set<Integer> MOVIE = Set.of(28,12,16,35,80,99,18,10751,14,36,27,10402,9648,10749,878,53,10752,37,10770);
    private static final Set<Integer> SERIES = Set.of(10759,16,35,80,99,18,10751,10762,9648,10763,10764,10765,10766,10767,10768,37);
    private static final Set<String> LEVELS = Set.of("more","less","never","normal");
    private final JdbcTemplate db;
    private final AuthService auth;
    private final ObjectMapper mapper;

    private Set<Integer> allowed(String type) {
        return switch (type) {
            case "movie" -> MOVIE;
            case "serie" -> SERIES;
            default -> throw new InputValidationException("Categoria inválida.");
        };
    }

    private long account(String email) {
        Long uid = auth.getUserIdByIdentifier(email);
        if (uid == null) throw new ResourceNotFoundException("Conta não encontrada");
        return uid;
    }

    public ProfileSettings profile(String email) {
        return profile(account(email));
    }

    ProfileSettings profile(long uid) {
        return read(uid, "global", ProfileSettings.class, ProfileSettings.DEFAULT);
    }

    @Transactional
    public ProfileSettings profile(String email, ProfileSettings input) {
        var ids = input.hiddenGenres();
        if (ids == null || ids.size() > MOVIE.size()+SERIES.size()
                || ids.stream().anyMatch(id -> id == null || (!MOVIE.contains(id) && !SERIES.contains(id)))) {
            throw new InputValidationException("Categoria inválida.");
        }
        var normalized = new ProfileSettings(ids.stream().distinct().sorted().toList(),
                input.hideRated(), input.hideHighlights(), input.reduceMotion());
        return store(email, "global", uid -> normalized);
    }

    RecommendationSettings read(long uid, String type) {
        return read(uid, type, RecommendationSettings.class, RecommendationSettings.EMPTY);
    }

    private <T> T read(long uid, String type, Class<T> format, T fallback) {
        var values = db.queryForList("select settings from recommendation_profiles where profile_key=?",
                String.class, uid + ":" + type);
        if (values.isEmpty()) return fallback;
        try {
            return mapper.readValue(values.getFirst(), format);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("Não foi possível carregar as preferências.", ex);
        }
    }

    @Transactional
    public RecommendationSettings genres(String email, String type, Map<Integer,String> levels) {
        var valid = allowed(type);
        var chosen = new LinkedHashMap<Integer,String>();
        levels.forEach((id, level) -> {
            if (id == null || !valid.contains(id) || level == null || !LEVELS.contains(level)) {
                throw new InputValidationException("Gênero ou preferência inválida.");
            }
            if (!level.equals("normal")) chosen.put(id,level);
        });
        return save(email, type, old -> new RecommendationSettings(chosen, old.feedback()));
    }

    @Transactional
    public RecommendationSettings react(String email, String type, Reaction item) {
        var valid = allowed(type);
        if (item.id() < 1 || item.id() > Integer.MAX_VALUE || item.choice()==null
                || !Set.of("more","less","normal").contains(item.choice())) {
            throw new InputValidationException("Título ou reação inválida.");
        }
        boolean remove = item.choice().equals("normal");
        if (!remove && (item.title()==null || item.title().isBlank() || item.title().length()>240 ||
                item.genreIds()==null || item.genreIds().size()>valid.size() ||
                item.genreIds().stream().anyMatch(id -> id==null || !valid.contains(id)))) {
            throw new InputValidationException("Dados do título inválidos.");
        }
        return save(email, type, old -> {
            var feedback = new ArrayList<>(old.feedback());
            feedback.removeIf(entry -> entry.id()==item.id());
            if (!remove) {
                feedback.addFirst(new Reaction(item.id(),item.choice(),item.title().strip(),
                        item.genreIds().stream().distinct().toList()));
            }
            if (feedback.size()>200) feedback.removeLast();
            return new RecommendationSettings(old.genres(),feedback);
        });
    }

    private RecommendationSettings save(String email, String type, UnaryOperator<RecommendationSettings> update) {
        return store(email, type, uid -> update.apply(read(uid,type)));
    }

    private <T> T store(String email, String type, java.util.function.LongFunction<T> build) {
        long uid = account(email);
        // Serializa inclusive a primeira gravação. Uma reação não deve apagar uma edição dos gêneros.
        db.queryForObject("select id from users where id=? for update", Long.class, uid);
        var settings = build.apply(uid);
        String key = uid + ":" + type;
        try {
            String json = mapper.writeValueAsString(settings);
            if (db.update("update recommendation_profiles set settings=? where profile_key=?",json,key)==0) {
                db.update("insert into recommendation_profiles(profile_key,settings) values (?,?)",key,json);
            }
            return settings;
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("Não foi possível salvar as preferências.",ex);
        }
    }
}
