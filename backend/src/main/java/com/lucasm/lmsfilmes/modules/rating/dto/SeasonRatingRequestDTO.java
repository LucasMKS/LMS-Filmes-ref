package com.lucasm.lmsfilmes.modules.rating.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

@Data
public class SeasonRatingRequestDTO {

    @NotBlank(message = "serieId é obrigatório")
    private String serieId;

    @NotNull(message = "seasonNumber é obrigatório")
    @Min(value = 1, message = "seasonNumber deve ser >= 1")
    private Integer seasonNumber;

    @NotNull(message = "rating é obrigatório")
    @DecimalMin(value = "0.5", message = "A nota mínima é 0.5")
    @DecimalMax(value = "10.0", message = "A nota máxima é 10.0")
    private Double rating;

    private String comment;
}
