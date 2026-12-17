package com.lucasm.lmsfilmes.shared.integration;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;

import java.time.Instant;
import java.util.concurrent.Executor;
import java.util.concurrent.atomic.AtomicBoolean;

@Slf4j
@Component
class LifeOsDispatcher {
    private final LifeOsOutboxRepository outbox;
    private final LifeOsTransport transport;
    private final Executor executor;
    private final AtomicBoolean running = new AtomicBoolean();

    LifeOsDispatcher(LifeOsOutboxRepository outbox, LifeOsTransport transport,
                     @Qualifier("taskExecutor") Executor executor) {
        this.outbox = outbox;
        this.transport = transport;
        this.executor = executor;
    }

    @TransactionalEventListener
    public void onCommit(LifeOsWebhookClient.Queued ignored) {
        dispatch();
    }

    // Recupera pendências após reinício, falha de envio ou um lote maior que o limite.
    @Scheduled(initialDelay = 5000, fixedDelay = 10000)
    public void dispatch() {
        if (!transport.enabled() || !running.compareAndSet(false, true)) return;
        try {
            executor.execute(() -> {
                try {
                    drain();
                } catch (RuntimeException e) {
                    log.warn("Fila do LifeOS pausada até a próxima verificação ({})", e.getClass().getSimpleName());
                } finally {
                    running.set(false);
                }
            });
        } catch (RuntimeException e) {
            running.set(false);
            log.warn("Avisos do LifeOS aguardam a próxima verificação");
        }
    }

    void drain() {
        for (int count = 0; count < 25; count++) {
            Instant now = Instant.now();
            var ready = outbox.ready(now, PageRequest.of(0, 1));
            if (ready.isEmpty()) return;
            var delivery = ready.get(0);
            int attempt = delivery.getAttempts() + 1;
            if (outbox.claim(delivery.getId(), delivery.getAttempts(), now, now.plusSeconds(60)) != 1) continue;
            // Nenhuma conexão com o banco permanece reservada durante a requisição.
            int status;
            try {
                status = transport.send(delivery);
            } catch (RuntimeException e) {
                status = 0;
            }
            if (status >= 200 && status < 300) {
                outbox.acknowledge(delivery.getId(), attempt);
            } else if (status == 400 || status == 422) {
                // Preserva a rejeição para diagnóstico, sem bloquear operações posteriores.
                outbox.reschedule(delivery.getId(), attempt, null);
                log.warn("LifeOS rejeitou evento {} (HTTP {})", delivery.getEventId(), status);
            } else {
                long delay = Math.min(900L, 10L << Math.min(7, attempt - 1));
                outbox.reschedule(delivery.getId(), attempt, Instant.now().plusSeconds(delay));
                log.warn("LifeOS indisponível para evento {} (tentativa {}, status {}), nova tentativa em {}s",
                        delivery.getEventId(), attempt, status, delay);
            }
        }
    }
}
