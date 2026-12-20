package com.lucasm.lmsfilmes;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.lucasm.lmsfilmes.modules.auth.service.AuthService;
import com.lucasm.lmsfilmes.modules.favorite.model.*;
import com.lucasm.lmsfilmes.modules.favorite.repository.*;
import com.lucasm.lmsfilmes.modules.favorite.service.SerieRewatchService;
import com.lucasm.lmsfilmes.modules.favorite.service.SerieRewatchService.Command;
import com.lucasm.lmsfilmes.modules.rating.model.RatingSerie;
import com.lucasm.lmsfilmes.modules.rating.repository.SerieRatingRepository;
import com.lucasm.lmsfilmes.modules.favorite.dto.WatchedEpisodeRequestDTO;
import com.lucasm.lmsfilmes.modules.favorite.service.WatchedEpisodeService;
import com.lucasm.lmsfilmes.shared.integration.LifeOsWebhookClient;
import com.lucasm.lmsfilmes.modules.rating.service.SerieRatingEventListener;
import com.lucasm.lmsfilmes.modules.rating.service.RateSerieService;
import com.lucasm.lmsfilmes.modules.catalog.service.SerieService;
import com.lucasm.lmsfilmes.modules.catalog.dto.SeriesDTO;
import com.lucasm.lmsfilmes.shared.event.SerieProgressEvent;
import static org.mockito.Mockito.mock;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.domain.EntityScan;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.context.annotation.*;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.annotation.*;

import java.time.LocalDateTime;

import static com.lucasm.lmsfilmes.modules.favorite.service.SerieRewatchService.Action.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

@DataJpaTest(showSql=false,properties="spring.jpa.properties.hibernate.dialect=org.hibernate.dialect.H2Dialect")
@ContextConfiguration(classes=SerieRewatchTest.Config.class)
@Transactional(propagation=Propagation.NOT_SUPPORTED)
class SerieRewatchTest {
    @Configuration
    @EntityScan(basePackageClasses={SerieRewatch.class, RatingSerie.class})
    @EnableJpaRepositories(basePackageClasses={SerieRewatchRepository.class, SerieRatingRepository.class},
            includeFilters=@ComponentScan.Filter(type=FilterType.ASSIGNABLE_TYPE,classes={
                WatchlistSerieRepository.class, SerieRatingRepository.class,
                SerieRewatchRepository.class, WatchedEpisodeRepository.class}))
    @Import({SerieRewatchService.class, WatchedEpisodeService.class})
    static class Config {
        @Bean ObjectMapper json() { return new ObjectMapper().findAndRegisterModules(); }
    }

    @MockitoBean LifeOsWebhookClient webhook;
    @Autowired WatchedEpisodeService episodes;
    @Autowired SerieRewatchService reviews;
    @Autowired WatchlistSerieRepository tracking;
    @Autowired SerieRatingRepository ratings;
    @Autowired WatchedEpisodeRepository watched;
    @MockitoBean AuthService auth;
    private static final LocalDateTime FIRST = LocalDateTime.of(2024,3,5,21,30);

    @Test void delayedCatalogUpdatesOnlyTheTotalAndPreservesItOnFailure() {
        var row = new RatingSerie();
        row.setUserId(12L);
        row.setSerieId("51");
        row.setRating(8d);
        row.setWatchedEpisodes(3);
        row.setTotalEpisodes(23);
        ratings.save(row);
        var catalog = mock(SerieService.class);
        var listener = new SerieRatingEventListener(mock(RateSerieService.class), catalog, ratings);
        var event = new SerieProgressEvent("51",12L);
        var info = mock(SeriesDTO.class);
        when(info.number_of_episodes()).thenReturn(25);
        when(catalog.getSeriesDetails("51",false)).thenThrow(new IllegalStateException()).thenReturn(info);
        listener.handleSerieProgress(event);
        assertEquals(23,ratings.findBySerieIdAndUserId("51",12L).orElseThrow().getTotalEpisodes());
        listener.handleSerieProgress(event);
        var after = ratings.findBySerieIdAndUserId("51",12L).orElseThrow();
        assertEquals(25,after.getTotalEpisodes());
        assertEquals(3,after.getWatchedEpisodes());
    }

    private void saveEpisode(int number) {
        var episode = new WatchedEpisode();
        episode.setUserId("7"); episode.setSerieId("42");
        episode.setSeasonNumber(1); episode.setEpisodeNumber(number);
        episode.setRating(9d); episode.setWatchedAt(FIRST);
        watched.save(episode);
    }

    @Test void cancellationAndRetriesPreserveTheOriginalViewing() {
        when(auth.getUserIdByIdentifier("person")).thenReturn(7L);
        when(auth.getUserIdByIdentifier("other")).thenReturn(8L);
        var title = new WatchlistSerie();
        title.setSerieId("42"); title.setUserId(7L); title.setStatus(WatchlistStatus.COMPLETED);
        tracking.save(title);
        var rated = new RatingSerie();
        rated.setUserId(7L); rated.setSerieId("42"); rated.setRating(8d); rated.setRewatchCount(2);
        ratings.save(rated);
        saveEpisode(3);
        var start = new Command(START,null,1);
        var first = reviews.apply("person","42",start);
        assertEquals(3,first.rewatchCount());
        assertEquals(0,watched.countByUserIdAndSerieId("7","42"));
        var episode = new WatchedEpisodeRequestDTO("42",1,1);
        var marked = episodes.markAsWatched(episode, "person");
        org.mockito.Mockito.verify(webhook).notifyEpisodeWatched("7","42",1,1,marked.getWatchedAt(),first.id());
        assertEquals(1,ratings.findBySerieIdAndUserId("42",7L).orElseThrow().getWatchedEpisodes());
        assertThrows(org.springframework.web.server.ResponseStatusException.class,
                () -> episodes.clearEpisodesForRewatch("42","person"));
        assertEquals(first,reviews.apply("person","42",start));
        assertEquals(1,watched.countByUserIdAndSerieId("7","42"));
        var cancel = new Command(CANCEL,first.id(),0);
        assertThrows(SerieRewatchService.Conflict.class,()->reviews.apply("other","42",cancel));
        assertThrows(SerieRewatchService.Conflict.class,()->reviews.apply("person","43",cancel));
        for (int i=0;i<2;i++) assertEquals(2,reviews.apply("person","42",cancel).rewatchCount());
        var original = watched.findByUserIdAndSerieIdOrderBySeasonNumberAscEpisodeNumberAsc("7","42");
        assertEquals(1,original.size());
        assertEquals(3,original.get(0).getEpisodeNumber());
        assertEquals(FIRST,original.get(0).getWatchedAt());
        assertEquals(9d,original.get(0).getRating());
        var second = reviews.apply("person","42",start);
        assertNotEquals(first.id(),second.id());
        var other = new WatchedEpisodeRequestDTO("42",1,2);
        episodes.markBatchAsWatched(java.util.List.of(episode,other),"person", "lifeos");
        assertEquals(2,ratings.findBySerieIdAndUserId("42",7L).orElseThrow().getWatchedEpisodes());
        episodes.unmarkAsWatched(episode,"person");
        org.mockito.Mockito.verify(webhook).notifyEpisodeUnwatched("7","42",1,1,second.id());
        assertEquals(1,ratings.findBySerieIdAndUserId("42",7L).orElseThrow().getWatchedEpisodes());
        assertEquals(0,ratings.findBySerieIdAndUserId("42",7L).orElseThrow().getTotalEpisodes());
        var done = new Command(COMPLETE,second.id(),0);
        assertEquals(3,reviews.apply("person","42",done).rewatchCount());
        assertThrows(SerieRewatchService.Conflict.class,
                () -> reviews.apply("person","42",new Command(CANCEL,second.id(),0)));
        assertEquals(3,ratings.findBySerieIdAndUserId("42",7L).orElseThrow().getRewatchCount());
        assertEquals(WatchlistStatus.COMPLETED,tracking.findByUserIdAndSerieId(7L,"42").orElseThrow().getStatus());
        assertTrue(reviews.history("other","42").isEmpty());
        var sessions = reviews.history("person","42");
        assertEquals(2,sessions.size());
        assertEquals(1,sessions.get(0).getWatchedCount());
        assertEquals(SerieRewatch.State.COMPLETED,sessions.get(0).getState());
        assertEquals(SerieRewatch.State.CANCELLED,sessions.get(1).getState());
    }
}
