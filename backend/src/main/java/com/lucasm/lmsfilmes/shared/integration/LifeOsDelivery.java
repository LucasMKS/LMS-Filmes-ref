package com.lucasm.lmsfilmes.shared.integration;

import jakarta.persistence.*;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "lifeos_outbox", indexes = {
        @Index(name = "lifeos_outbox_due", columnList = "available_at,id"),
        @Index(name = "lifeos_outbox_stream", columnList = "stream_key,id")
})
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class LifeOsDelivery {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "event_id", nullable = false, updatable = false, unique = true)
    private UUID eventId;

    @Column(name = "stream_key", nullable = false, updatable = false)
    private String streamKey;

    @Column(nullable = false, updatable = false, columnDefinition = "text")
    private String payload;

    @Column(name = "available_at")
    private Instant availableAt;

    @Column(nullable = false)
    private int attempts;

    LifeOsDelivery(String streamKey, String payload) {
        this.streamKey = streamKey;
        this.payload = payload;
        this.eventId = UUID.randomUUID();
        this.availableAt = Instant.now();
    }
}
