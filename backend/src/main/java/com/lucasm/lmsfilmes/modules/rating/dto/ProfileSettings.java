package com.lucasm.lmsfilmes.modules.rating.dto;

import java.util.List;

public record ProfileSettings(List<Integer> hiddenGenres, boolean hideRated,
                              boolean hideHighlights, boolean reduceMotion) {
    public static final ProfileSettings DEFAULT = new ProfileSettings(List.of(), false, false, false);
}
