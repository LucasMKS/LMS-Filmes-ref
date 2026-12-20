package com.lucasm.lmsfilmes.modules.favorite.controller;

import com.lucasm.lmsfilmes.modules.favorite.dto.WatchedEpisodeRequestDTO;
import com.lucasm.lmsfilmes.modules.favorite.model.WatchedEpisode;
import com.lucasm.lmsfilmes.modules.favorite.service.WatchedEpisodeService;
import com.lucasm.lmsfilmes.modules.favorite.service.SerieRewatchService;
import com.lucasm.lmsfilmes.modules.favorite.repository.SerieRewatchRepository;
import org.springframework.http.CacheControl;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping({
        "/watched/episodes", "/lms-favorite/watched/episodes", "/lmsfavorite/watched/episodes",
        "/watchlist/watched-episodes", "/lms-favorite/watchlist/watched-episodes", "/lmsfavorite/watchlist/watched-episodes"
})
@RequiredArgsConstructor
public class WatchedEpisodeController {

    private final WatchedEpisodeService watchedEpisodeService;
    private final SerieRewatchService rewatches;

    @GetMapping("/serie/{serieId}/rewatches")
    public ResponseEntity<List<SerieRewatchRepository.Summary>> history(
            @PathVariable String serieId, Authentication auth) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(rewatches.history(auth.getName(),serieId));
    }

    @PostMapping("/serie/{serieId}/rewatches")
    public ResponseEntity<SerieRewatchService.Result> rewatch(
            @PathVariable String serieId, @RequestBody SerieRewatchService.Command command, Authentication auth) {
        if (command.action() == null || (command.action()==SerieRewatchService.Action.START) != (command.id()==null)) {
            return ResponseEntity.badRequest().build();
        }
        try {
            return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(rewatches.apply(auth.getName(),serieId,command));
        } catch (SerieRewatchService.Conflict e) {
            return ResponseEntity.status(409).build();
        }
    }

    @PostMapping
    public ResponseEntity<WatchedEpisode> markAsWatched(
            @RequestBody WatchedEpisodeRequestDTO dto,
            @RequestHeader(value = "X-Sync-Source", required = false) String syncSource,
            Authentication authentication) {
        return ResponseEntity.ok(watchedEpisodeService.markAsWatched(dto, authentication.getName(), syncSource));
    }

    @PostMapping("/batch")
    public ResponseEntity<List<WatchedEpisode>> markBatchAsWatched(
            @RequestBody List<WatchedEpisodeRequestDTO> dtos,
            @RequestHeader(value = "X-Sync-Source", required = false) String syncSource,
            Authentication authentication) {
        return ResponseEntity.ok(watchedEpisodeService.markBatchAsWatched(dtos, authentication.getName(), syncSource));
    }

    @DeleteMapping
    public ResponseEntity<Void> unmarkAsWatched(
            @RequestParam(required = false) String serieId,
            @RequestParam(required = false) Integer seasonNumber,
            @RequestParam(required = false) Integer episodeNumber,
            @RequestBody(required = false) WatchedEpisodeRequestDTO bodyDto,
            @RequestHeader(value = "X-Sync-Source", required = false) String syncSource,
            Authentication authentication) {

        WatchedEpisodeRequestDTO dto = bodyDto != null ? bodyDto : new WatchedEpisodeRequestDTO(serieId, seasonNumber, episodeNumber);
        watchedEpisodeService.unmarkAsWatched(dto, authentication.getName(), syncSource);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/progress")
    public ResponseEntity<java.util.Map<String, List<WatchedEpisodeService.Progress>>> progress(
            @RequestBody List<String> ids, Authentication authentication) {
        if (ids.isEmpty() || ids.size() > 25 || ids.stream().anyMatch(id -> id == null || id.isBlank())) {
            return ResponseEntity.badRequest().build();
        }
        return ResponseEntity.ok().cacheControl(org.springframework.http.CacheControl.noStore())
                .body(watchedEpisodeService.getProgress(ids, authentication.getName()));
    }

    @GetMapping("/serie/{serieId}")
    public ResponseEntity<List<WatchedEpisode>> getWatchedEpisodes(
            @PathVariable String serieId,
            Authentication authentication) {
        return ResponseEntity.ok(watchedEpisodeService.getWatchedEpisodes(serieId, authentication.getName()));
    }

    @DeleteMapping("/serie/{serieId}/rewatch")
    public ResponseEntity<Void> clearForRewatch(
            @PathVariable String serieId,
            Authentication authentication) {
        watchedEpisodeService.clearEpisodesForRewatch(serieId, authentication.getName());
        return ResponseEntity.noContent().build();
    }
}
