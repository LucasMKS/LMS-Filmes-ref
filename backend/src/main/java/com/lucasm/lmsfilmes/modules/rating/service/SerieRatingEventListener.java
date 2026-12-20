package com.lucasm.lmsfilmes.modules.rating.service;

import com.lucasm.lmsfilmes.shared.event.SerieProgressEvent;
import com.lucasm.lmsfilmes.shared.event.SerieRewatchEvent;
import com.lucasm.lmsfilmes.modules.catalog.service.SerieService;
import com.lucasm.lmsfilmes.modules.rating.repository.SerieRatingRepository;
import org.springframework.transaction.event.TransactionalEventListener;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;

@Slf4j
@Component
@RequiredArgsConstructor
public class SerieRatingEventListener {

    private final RateSerieService rateSerieService;

    private final SerieService catalog;
    private final SerieRatingRepository ratings;

    @EventListener
    public void handleSerieRewatch(SerieRewatchEvent event) {
        rateSerieService.incrementRewatch(event.serieId(), event.email());
    }

    // A consulta ao TMDB não bloqueia a marcação. Nunca altera progresso ou revisões.
    @Async
    @TransactionalEventListener
    public void handleSerieProgress(SerieProgressEvent event) {
        try {
            var details = catalog.getSeriesDetails(event.serieId(), false);
            if (details != null && details.number_of_episodes() > 0) {
                ratings.updateTotalEpisodes(event.userId(), event.serieId(), details.number_of_episodes());
            }
        } catch (Exception e) {
            log.warn("Total de episódios indisponível para a série {}", event.serieId());
        }
    }
}
