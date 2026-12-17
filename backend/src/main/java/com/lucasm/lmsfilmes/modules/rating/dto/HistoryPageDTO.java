package com.lucasm.lmsfilmes.modules.rating.dto;

import java.time.LocalDateTime;
import java.util.List;

public record HistoryPageDTO(List<Entry> items, String nextCursor, List<Integer> years) {
    public record Entry(String key, String type, LocalDateTime date, String mediaId,
                        String title, String posterPath, Integer season, Integer episode,
                        Double rating, int repeats) {}
}
