package com.lucasm.lmsfilmes.modules.rating.dto;

import java.time.LocalDate;
import java.util.List;

public record RetrospectiveDTO(int year, List<Integer> years, long movies, long series, long watched,
                               long movieReplays, long estimatedMinutes, Double averageRating,
                               int activeDays, int longestStreak, LocalDate streakStart,
                               List<Month> months, List<Title> bestRated, List<Show> mostWatched,
                               List<Title> topRated) {
    public record Month(int month, long activities, int activeDays) {}
    public record Title(String type, String id, String title, String posterPath, double rating,
                        Integer season, Integer episode) {}
    public record Show(String id, String title, String posterPath, long episodes) {}
}
