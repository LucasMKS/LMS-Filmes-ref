package com.lucasm.lmsfilmes.shared.integration;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;

public interface LifeOsOutboxRepository extends JpaRepository<LifeOsDelivery, Long> {
    // Os eventos de uma conta e título aguardam o anterior, inclusive durante novas tentativas.
    @Query("""
            select d from LifeOsDelivery d
            where d.availableAt <= :now and not exists (
                select 1 from LifeOsDelivery prior where prior.streamKey = d.streamKey
                  and prior.id < d.id and prior.availableAt is not null
            )
            order by d.availableAt, d.id
            """)
    List<LifeOsDelivery> ready(Instant now, Pageable limit);

    // A reserva expira se o processo parar. A versão da tentativa impede que um worker
    // atrasado confirme ou reagende um envio já assumido por outra instância.
    @Modifying
    @Transactional
    @Query("""
            update LifeOsDelivery d set d.attempts = d.attempts + 1, d.availableAt = :until
            where d.id = :id and d.attempts = :attempts and d.availableAt <= :now
            """)
    int claim(long id, int attempts, Instant now, Instant until);

    @Modifying
    @Transactional
    @Query("delete from LifeOsDelivery d where d.id = :id and d.attempts = :attempts")
    int acknowledge(long id, int attempts);

    @Modifying
    @Transactional
    @Query("update LifeOsDelivery d set d.availableAt = :next where d.id = :id and d.attempts = :attempts")
    int reschedule(long id, int attempts, Instant next);
}
