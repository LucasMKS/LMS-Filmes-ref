package com.lucasm.lmsfilmes.modules.rating.dto;

import java.util.List;
import java.util.Map;

public record RecommendationSettings(Map<Integer, String> genres, List<Reaction> feedback) {
    public static final RecommendationSettings EMPTY = new RecommendationSettings(Map.of(), List.of());

    public record Reaction(long id, String choice, String title, List<Integer> genreIds) {}
}
