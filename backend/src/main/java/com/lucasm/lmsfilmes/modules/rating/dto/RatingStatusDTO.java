package com.lucasm.lmsfilmes.modules.rating.dto;

import java.io.Serializable;

public record RatingStatusDTO(String rating, String comment, Integer rewatchCount) implements Serializable {
    public RatingStatusDTO(String rating, String comment) { this(rating,comment,null); }
}
