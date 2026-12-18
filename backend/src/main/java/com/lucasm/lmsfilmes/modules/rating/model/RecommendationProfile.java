package com.lucasm.lmsfilmes.modules.rating.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** Uma seleção de preferências por conta e categoria, sem alterar avaliações ou listas. */
@Entity
@Table(name = "recommendation_profiles")
public class RecommendationProfile {
    @Id
    @Column(name = "profile_key", length = 32)
    private String key;

    @Column(name = "settings", nullable = false, columnDefinition = "TEXT")
    private String settings;
}
