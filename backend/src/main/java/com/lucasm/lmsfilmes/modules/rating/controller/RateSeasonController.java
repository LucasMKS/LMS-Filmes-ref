package com.lucasm.lmsfilmes.modules.rating.controller;

import com.lucasm.lmsfilmes.modules.rating.dto.SeasonRatingRequestDTO;
import com.lucasm.lmsfilmes.modules.rating.model.RatingSeason;
import com.lucasm.lmsfilmes.modules.rating.service.RateSeasonService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping({
        "/rate/seasons", "/lms-rating/rate/seasons", "/lmsrating/rate/seasons",
        "/rate/season", "/lms-rating/rate/season", "/lmsrating/rate/season"
})
@RequiredArgsConstructor
public class RateSeasonController {

    private final RateSeasonService rateSeasonService;

    @PostMapping
    public ResponseEntity<RatingSeason> rateSeason(
            @Valid @RequestBody SeasonRatingRequestDTO request,
            Authentication authentication) {
        return ResponseEntity.ok(rateSeasonService.rateSeason(request, authentication.getName()));
    }

    @GetMapping("/serie/{serieId}")
    public ResponseEntity<List<RatingSeason>> getSeasonRatings(
            @PathVariable String serieId,
            Authentication authentication) {
        if (authentication == null || authentication.getName() == null) {
            return ResponseEntity.ok(List.of());
        }
        return ResponseEntity.ok(rateSeasonService.getSeasonRatings(serieId, authentication.getName()));
    }

    @GetMapping("/serie/{serieId}/season/{seasonNumber}")
    public ResponseEntity<RatingSeason> getSeasonRating(
            @PathVariable String serieId,
            @PathVariable int seasonNumber,
            Authentication authentication) {
        if (authentication == null || authentication.getName() == null) {
            return ResponseEntity.ok().build();
        }
        return ResponseEntity.ok(rateSeasonService.getSeasonRating(serieId, seasonNumber, authentication.getName()));
    }

    @DeleteMapping("/serie/{serieId}/season/{seasonNumber}")
    public ResponseEntity<Void> deleteSeasonRating(
            @PathVariable String serieId,
            @PathVariable int seasonNumber,
            Authentication authentication) {
        if (authentication != null && authentication.getName() != null) {
            rateSeasonService.deleteSeasonRating(serieId, seasonNumber, authentication.getName());
        }
        return ResponseEntity.noContent().build();
    }
}
