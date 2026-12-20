package com.lucasm.lmsfilmes;

import com.lucasm.lmsfilmes.modules.auth.service.AuthService;
import com.lucasm.lmsfilmes.modules.favorite.model.WatchedEpisode;
import com.lucasm.lmsfilmes.modules.favorite.model.WatchlistSerie;
import com.lucasm.lmsfilmes.modules.favorite.repository.*;
import com.lucasm.lmsfilmes.modules.favorite.service.*;
import com.lucasm.lmsfilmes.modules.rating.dto.SerieRatingRequestDTO;
import com.lucasm.lmsfilmes.modules.rating.model.RatingSerie;
import com.lucasm.lmsfilmes.modules.rating.repository.SerieRatingRepository;
import com.lucasm.lmsfilmes.modules.rating.service.RateSerieService;
import com.lucasm.lmsfilmes.modules.catalog.repository.SerieRepository;
import com.lucasm.lmsfilmes.shared.integration.LifeOsWebhookClient;
import org.junit.jupiter.api.*;
import org.mockito.*;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static com.lucasm.lmsfilmes.modules.favorite.model.WatchlistStatus.*;

@ExtendWith(MockitoExtension.class)
class SeriesTrackingTest {
    @Mock AuthService auth;
    @Mock WatchlistSerieRepository tracked;
    @Mock WatchlistMovieRepository movies;
    @Mock SerieRatingRepository ratings;
    @Mock SerieRepository catalog;
    @Mock LifeOsWebhookClient webhook;
    @Mock ApplicationEventPublisher events;
    @Mock WatchedEpisodeRepository episodes;
    @Mock com.lucasm.lmsfilmes.modules.favorite.repository.SerieRewatchRepository reviews;
    @InjectMocks RateSerieService service;
    @InjectMocks WatchlistService watchlist;
    @InjectMocks WatchedEpisodeService history;

    @BeforeEach void account() {
        when(auth.getUserIdByIdentifier("lucas")).thenReturn(7L);
    }

    private SerieRatingRequestDTO request() {
        var request = new SerieRatingRequestDTO();
        request.setSerieId("42");
        request.setRating(8.0);
        return request;
    }

    @Test void newRatingAndUpdateAlwaysTrackWithoutLoop() {
        when(ratings.save(any(RatingSerie.class))).thenAnswer(i -> i.getArgument(0));
        var req = request();
        service.rateSerie(req, "lucas");
        req.setRating(9.0);
        service.rateSerie(req, "lucas", "lifeos");
        verify(tracked, times(2)).trackRated(7L, "42");
        verify(webhook).notifyMediaRated("7", "SERIES", "42", 8.0, 0);
        verifyNoMoreInteractions(webhook);
    }

    @Test void trackingFailureFailsTheRating() {
        var req = request();
        when(tracked.trackRated(7L, "42")).thenThrow(new IllegalStateException());
        assertThrows(IllegalStateException.class, () -> service.rateSerie(req, "lucas"));
        verifyNoInteractions(ratings, webhook);
    }

    @Test void rewatchAndPostponeDoNotReopenRatedSeries() {
        var rating = new RatingSerie();
        rating.setRating(8.0);
        when(ratings.findBySerieIdAndUserId("42", 7L)).thenReturn(Optional.of(rating));
        for (var requested : List.of(WATCHING, PLAN_TO_WATCH)) {
            assertEquals(COMPLETED, watchlist.updateSerieStatus("42", requested, "lucas").getStatus());
            assertEquals(requested, watchlist.updateSerieStatus("11", requested, "lucas").getStatus());
        }
        verify(tracked, never()).delete(any());
    }

    @Test void stopTrackingIsPersistentAndReversibleWithoutDeletingHistory() {
        var item = new WatchlistSerie();
        item.setUserId(7L);
        item.setSerieId("42");
        item.setStatus(COMPLETED);
        when(tracked.findByUserIdAndSerieId(7L,"42")).thenReturn(Optional.of(item));
        when(tracked.findByUserIdOrderByAddedAtDesc(7L)).thenReturn(List.of(item));
        when(tracked.findByUserIdAndSerieIdIn(7L,List.of("42"))).thenReturn(List.of(item));

        watchlist.removeSerieFromWatchlist("42","lucas");
        watchlist.removeSerieFromWatchlist("42","lucas");
        assertEquals(DROPPED,item.getStatus());
        verify(tracked).save(item);
        verify(tracked,never()).delete(any());
        verify(webhook).notifyWatchlistChanged("7","SERIES","42",false);
        assertTrue(watchlist.getUserWatchlistSeries("lucas").isEmpty());
        assertFalse(watchlist.getSerieWatchlistStatus("42","lucas").isInWatchlist());
        assertFalse(watchlist.getSerieWatchlistStatuses(List.of("42"),"lucas").get("42").isInWatchlist());
        verifyNoInteractions(episodes,ratings);

        var rating = new RatingSerie();
        rating.setRating(8.5);
        when(ratings.findBySerieIdAndUserId("42",7L)).thenReturn(Optional.of(rating));
        assertEquals(COMPLETED,watchlist.updateSerieStatus("42",PLAN_TO_WATCH,"lucas").getStatus());
        assertEquals(List.of(item),watchlist.getUserWatchlistSeries("lucas"));
        verify(webhook).notifyWatchlistChanged("7","SERIES","42",true,"COMPLETED");
        watchlist.toggleSerieWatchlist("42",PLAN_TO_WATCH,"lucas");
        assertEquals(DROPPED,item.getStatus());
    }

    @Test void removingAnOrdinaryQueueItemStillDeletesIt() {
        var item = new WatchlistSerie();
        item.setUserId(7L);
        item.setSerieId("24");
        item.setStatus(PLAN_TO_WATCH);
        when(tracked.findByUserIdAndSerieId(7L,"24")).thenReturn(Optional.of(item));
        watchlist.removeSerieFromWatchlist("24","lucas");
        verify(tracked).delete(item);
        verify(webhook).notifyWatchlistChanged("7","SERIES","24",false);
    }

    @Test void progressIsAccountScopedAndReturnsEmptyLists() {
        var episode = new WatchedEpisode();
        episode.setSerieId("42");
        episode.setSeasonNumber(1);
        episode.setEpisodeNumber(2);
        var ids = List.of("42", "11");
        when(episodes.findByUserIdAndSerieIdIn("7", ids)).thenReturn(List.of(episode));
        var result = history.getProgress(ids, "lucas");
        assertEquals(2, result.get("42").get(0).episodeNumber());
        assertEquals(List.of(), result.get("11"));
    }
}
