package com.lucasm.lmsfilmes.modules.auth.repository;

import com.lucasm.lmsfilmes.modules.auth.model.PasswordResetToken;
import com.lucasm.lmsfilmes.modules.auth.model.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface PasswordResetTokenRepository extends JpaRepository<PasswordResetToken, Long> {

    Optional<PasswordResetToken> findByToken(String token);

    void deleteByUser(User user);

    @Modifying
    @Query("delete from PasswordResetToken t where t.id = :id")
    int consume(@Param("id") Long id);
}
