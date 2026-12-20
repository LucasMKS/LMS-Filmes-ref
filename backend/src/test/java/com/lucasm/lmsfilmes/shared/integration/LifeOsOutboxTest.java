package com.lucasm.lmsfilmes.shared.integration;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.domain.EntityScan;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.*;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.ArrayDeque;
import java.util.concurrent.Executor;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@DataJpaTest(showSql = false, properties = "spring.jpa.properties.hibernate.dialect=${spring.jpa.database-platform:org.hibernate.dialect.H2Dialect}")
@ContextConfiguration(classes = LifeOsOutboxTest.Config.class)
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class LifeOsOutboxTest {
    @Configuration
    @EntityScan(basePackageClasses = LifeOsDelivery.class)
    @EnableJpaRepositories(basePackageClasses = LifeOsOutboxRepository.class)
    @Import({LifeOsWebhookClient.class, LifeOsDispatcher.class})
    static class Config {
        @Bean ObjectMapper json() { return new ObjectMapper(); }
        @Bean Tasks taskExecutor() { return new Tasks(); }
    }

    static class Tasks implements Executor {
        final ArrayDeque<Runnable> queue = new ArrayDeque<>();
        public void execute(Runnable action) { queue.add(action); }
        void runNext() { queue.remove().run(); }
    }

    @MockBean LifeOsTransport transport;
    @Autowired LifeOsOutboxRepository outbox;
    @Autowired LifeOsWebhookClient client;
    @Autowired LifeOsDispatcher dispatcher;
    @Autowired TransactionTemplate tx;
    @Autowired Tasks tasks;
    @Autowired ObjectMapper json;

    @Autowired javax.sql.DataSource dataSource;

    @BeforeEach void prepare() throws java.sql.SQLException {
        try (var db = dataSource.getConnection()) {
            assertTrue(db.getMetaData().getURL().startsWith("jdbc:h2:mem:")
                    || db.getMetaData().getURL().matches("jdbc:postgresql://127[.]0[.]0[.]1:[0-9]+/lms_outbox_test"),
                    "Execute somente em um banco de teste isolado");
        }
        outbox.deleteAllInBatch();
        when(transport.enabled()).thenReturn(true);
        while (!tasks.queue.isEmpty()) tasks.runNext();
    }

    @Test void eventsPreserveStatusTimestampAndRewatchIdentity() throws Exception {
        var at = java.time.LocalDateTime.parse("2026-09-11T19:21:03");
        var id = java.util.UUID.randomUUID();
        tx.executeWithoutResult(status -> {
            client.notifyWatchlistChanged("7","SERIES","42",true,"COMPLETED");
            client.notifyEpisodeWatched("7","42",1,3,at,id);
            client.notifyEpisodeUnwatched("7","42",1,3,id);
        });
        var rows = outbox.findAll(org.springframework.data.domain.Sort.by("id"));
        assertEquals(3,rows.size());
        assertEquals("COMPLETED",json.readTree(rows.get(0).getPayload()).path("watchlistStatus").asText());
        var watched = json.readTree(rows.get(1).getPayload());
        assertEquals(at.toString(),watched.path("watchedAt").asText());
        assertEquals(id.toString(),watched.path("rewatchId").asText());
        assertEquals(id.toString(),json.readTree(rows.get(2).getPayload()).path("rewatchId").asText());
    }

    @Test void rollbackAndDisabledIntegrationLeaveNoWork() {
        tx.executeWithoutResult(status -> {
            client.notifyEpisodeWatched("7","42",1,3);
            assertEquals(1,outbox.count());
            assertTrue(tasks.queue.isEmpty());
            status.setRollbackOnly();
        });
        assertEquals(0,outbox.count());
        assertTrue(tasks.queue.isEmpty());
        when(transport.enabled()).thenReturn(false);
        client.notifyEpisodeWatched("7","42",1,3);
        assertEquals(0,outbox.count());
        assertTrue(tasks.queue.isEmpty());
    }

    @Test void retriesKeepTheIdAndOrderWithoutBlockingAnotherAccount() throws Exception {
        var calls = new java.util.ArrayList<LifeOsDelivery>();
        when(transport.send(any())).thenAnswer(invocation -> {
            assertFalse(TransactionSynchronizationManager.isActualTransactionActive());
            calls.add(invocation.getArgument(0));
            return calls.size()==1 ? 503 : 204;
        });
        tx.executeWithoutResult(status -> {
            client.notifyEpisodeWatched("7","42",1,3);
            client.notifyEpisodeUnwatched("7","42",1,3);
            client.notifyWatchlistChanged("8","SERIES","42",true);
            assertTrue(tasks.queue.isEmpty());
        });
        assertEquals(1,tasks.queue.size());
        tasks.runNext();
        assertEquals(2,calls.size());
        assertEquals(2,outbox.count());
        assertEquals("8",json.readTree(calls.get(1).getPayload()).path("userId").asText());
        var first = calls.get(0);
        assertTrue(outbox.findById(first.getId()).orElseThrow().getAvailableAt().isAfter(Instant.now()));
        outbox.reschedule(first.getId(),1,Instant.now().minusSeconds(1));
        new LifeOsDispatcher(outbox,transport,Runnable::run).dispatch();
        assertEquals(4,calls.size());
        assertEquals(first.getEventId(),calls.get(2).getEventId());
        var last = json.readTree(calls.get(3).getPayload());
        assertEquals("EPISODE_UNWATCHED",last.path("event").asText());
        assertEquals(3,last.path("episodeNumber").asInt());
        assertEquals(0,outbox.count());
    }

    @Test void expiredReservationCanBeRecoveredAndOldWorkerCannotAcknowledgeIt() {
        client.notifyMediaRated("7","SERIES","42",8.5,1);
        var row = outbox.findAll().get(0);
        var now = Instant.now();
        assertEquals(1,outbox.claim(row.getId(),0,now,now.plusSeconds(60)));
        assertEquals(0,outbox.claim(row.getId(),0,now,now.plusSeconds(60)));
        tasks.runNext();
        verify(transport,never()).send(any());
        assertEquals(1,outbox.claim(row.getId(),1,now.plusSeconds(61),now.plusSeconds(120)));
        assertEquals(0,outbox.acknowledge(row.getId(),1));
        assertEquals(1,outbox.count());
    }

    @Test void invalidEventIsIsolatedAndTemporaryNetworkFailureIsRetried() {
        when(transport.send(any())).thenReturn(422).thenThrow(new IllegalStateException("offline")).thenReturn(200);
        client.notifyMediaRated("7","SERIES","42",8.5,1);
        client.notifyWatchlistChanged("7","SERIES","42",false);
        tasks.runNext();
        var rows = outbox.findAll();
        assertEquals(2,rows.size());
        assertEquals(1,rows.stream().filter(row -> row.getAvailableAt()==null).count());
        var retry = rows.stream().filter(row -> row.getAvailableAt()!=null).findFirst().orElseThrow();
        outbox.reschedule(retry.getId(),1,Instant.now().minusSeconds(1));
        dispatcher.dispatch();
        tasks.runNext();
        assertEquals(1,outbox.count());
        assertNull(outbox.findAll().get(0).getAvailableAt());
    }
}
