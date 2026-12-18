package com.lucasm.lmsfilmes.modules.rating.dto;

import java.util.List;

public record RecommendationPageDTO(List<Reference> references, List<Pick> items, Integer nextPage,
                                    boolean popular, boolean partial, RecommendationSettings settings) {
    public record Reference(long id, String title, Double rating, boolean favorite) {}
    public record Pick(long id, String title, String posterPath, String backdropPath, String releaseDate,
                       double voteAverage, List<Integer> genreIds, List<Long> referenceIds) {}
}
