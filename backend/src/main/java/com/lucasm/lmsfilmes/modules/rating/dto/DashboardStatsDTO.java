package com.lucasm.lmsfilmes.modules.rating.dto;

import java.util.List;

public record DashboardStatsDTO(
        long totalMovies, long totalMoviesRated, long totalSeries, long totalEpisodesWatched,
        long estimatedMinutesSpent, long estimatedHoursSpent, long estimatedDaysSpent,
        double averageMovieRating, double averageSerieRating, double averageRating,
        List<Integer> years, List<Band> distribution, List<RecentTitle> recent, Library library
) {
    public record Band(int bucket, long movies, long series) {}
    public record RecentTitle(String type, String id, String title, String posterPath, double rating) {}
    public record Library(long watchlist, long tracking, long lists, long items) {}
}
