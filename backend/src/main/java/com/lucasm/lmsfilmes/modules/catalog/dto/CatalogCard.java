package com.lucasm.lmsfilmes.modules.catalog.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

/** Só metadados públicos usados nos cartões da biblioteca. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record CatalogCard(
        Number id, String title, String name, String poster_path, String backdrop_path,
        String release_date, String first_air_date, double vote_average
) {
    public static CatalogCard movie(TmdbDTO movie) {
        return new CatalogCard(movie.id(), movie.title(), null, movie.poster_path(), null,
                movie.release_date(), null, movie.vote_average());
    }

    public static CatalogCard serie(SeriesDTO serie) {
        return new CatalogCard(serie.id(), null, serie.name(), serie.poster_path(), serie.backdrop_path(),
                null, serie.first_air_date(), serie.vote_average());
    }
}
