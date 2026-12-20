package com.lucasm.lmsfilmes.modules.favorite.model;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.LocalDateTime;
import java.util.UUID;

@Getter
@Setter
@Entity
@Table(name="serie_rewatch_history", uniqueConstraints = {
        @UniqueConstraint(name="uq_serie_rewatch_active",columnNames={"user_id","serie_id","active"})
})
public class SerieRewatch {
    public enum State { ACTIVE, COMPLETED, CANCELLED }

    @Id @GeneratedValue(strategy=GenerationType.UUID)
    private UUID id;
    @Column(name="user_id",nullable=false)
    private Long userId;
    @Column(name="serie_id",nullable=false)
    private String serieId;
    // Somente a revisão aberta tem valor. Várias revisões encerradas podem coexistir.
    private Boolean active;
    @Enumerated(EnumType.STRING) @Column(nullable=false)
    private State state;
    @Column(nullable=false)
    private LocalDateTime startedAt;
    private LocalDateTime endedAt;
    @Column(nullable=false)
    private int previousCount;
    private int watchedCount;
    @Column(columnDefinition="text",nullable=false)
    private String previousEpisodes;
    @Column(columnDefinition="text")
    private String reviewedEpisodes;
}
