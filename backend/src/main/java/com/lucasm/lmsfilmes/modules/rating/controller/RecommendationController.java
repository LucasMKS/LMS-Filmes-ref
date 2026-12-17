package com.lucasm.lmsfilmes.modules.rating.controller;

import com.lucasm.lmsfilmes.core.exception.InputValidationException;
import com.lucasm.lmsfilmes.modules.rating.dto.RecommendationPageDTO;
import com.lucasm.lmsfilmes.modules.rating.service.RecommendationService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
public class RecommendationController {
    private final RecommendationService recommendations;

    @GetMapping("/rate/recommendations")
    public ResponseEntity<RecommendationPageDTO> getRecommendations(Authentication account,
            @RequestParam(defaultValue = "movie") String type, @RequestParam(defaultValue = "1") String page) {
        if (!page.matches("[1-9][0-9]?")) throw new InputValidationException("Página inválida.");
        var selection = recommendations.select(account.getName(), type, Integer.parseInt(page));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(selection);
    }
}
