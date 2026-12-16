package com.lucasm.lmsfilmes.modules.notification.scheduler;

import com.lucasm.lmsfilmes.modules.notification.service.SseEmitterManager;
import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.Map;
import java.util.concurrent.ThreadLocalRandom;

@Component
@RequiredArgsConstructor
public class MediaNotificationScheduler {
    private final SseEmitterManager sseEmitterManager;

    // O sinal é público. Cada navegador escolhe apenas entre os filmes da própria conta.
    @Scheduled(cron = "0 30 18 * * *")
    public void suggestDailyMovie() {
        sseEmitterManager.broadcast("POPCORN_SESSION", Map.of("draw", ThreadLocalRandom.current().nextDouble()));
    }
}
