package com.lucasm.lmsfilmes.modules.rating.controller;

import com.lucasm.lmsfilmes.core.exception.InputValidationException;
import com.lucasm.lmsfilmes.modules.rating.dto.RecommendationPageDTO;
import com.lucasm.lmsfilmes.modules.rating.dto.ProfileSettings;
import com.lucasm.lmsfilmes.modules.rating.service.RecommendationService;
import com.lucasm.lmsfilmes.modules.rating.dto.RecommendationSettings;
import com.lucasm.lmsfilmes.modules.rating.service.RecommendationPreferences;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequiredArgsConstructor
public class RecommendationController {
    private final RecommendationService recommendations;
    private final RecommendationPreferences preferences;

    @GetMapping("/rate/preferences")
    public ResponseEntity<ProfileSettings> profile(Authentication account) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(preferences.profile(account.getName()));
    }

    @PutMapping("/rate/preferences")
    public ResponseEntity<ProfileSettings> updateProfile(Authentication account, @RequestBody ProfileSettings input) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(preferences.profile(account.getName(),input));
    }

    @PutMapping("/rate/recommendations/genres")
    public ResponseEntity<RecommendationSettings> genres(Authentication account, @RequestParam String type,
            @RequestBody Map<Integer,String> levels) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(preferences.genres(account.getName(),type,levels));
    }

    @PutMapping("/rate/recommendations/feedback")
    public ResponseEntity<RecommendationSettings> feedback(Authentication account, @RequestParam String type,
            @RequestBody RecommendationSettings.Reaction item) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(preferences.react(account.getName(),type,item));
    }

    @GetMapping("/rate/recommendations")
    public ResponseEntity<RecommendationPageDTO> getRecommendations(Authentication account,
            @RequestParam(defaultValue = "movie") String type, @RequestParam(defaultValue = "1") String page,
            @RequestParam(defaultValue = "0") int seed) {
        if (!page.matches("[1-9][0-9]?")) throw new InputValidationException("Página inválida.");
        var selection = recommendations.select(account.getName(), type, Integer.parseInt(page), seed);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(selection);
    }
}
