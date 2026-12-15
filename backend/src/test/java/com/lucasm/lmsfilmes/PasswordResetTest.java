package com.lucasm.lmsfilmes;

import com.lucasm.lmsfilmes.core.exception.ResourceNotFoundException;
import com.lucasm.lmsfilmes.core.security.JWTUtils;
import com.lucasm.lmsfilmes.modules.auth.dto.AuthDTO;
import com.lucasm.lmsfilmes.modules.auth.model.PasswordResetToken;
import com.lucasm.lmsfilmes.modules.auth.model.User;
import com.lucasm.lmsfilmes.modules.auth.repository.PasswordResetTokenRepository;
import com.lucasm.lmsfilmes.modules.auth.repository.UserRepository;
import com.lucasm.lmsfilmes.modules.auth.service.AuthService;
import com.lucasm.lmsfilmes.shared.event.PasswordResetEvent;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class PasswordResetTest {
    @Mock UserRepository users;
    @Mock PasswordResetTokenRepository tokens;
    @Mock PasswordEncoder encoder;
    @Mock JWTUtils jwt;
    @Mock ApplicationEventPublisher events;
    @InjectMocks AuthService auth;

    @Test
    void newLinkUsesAFragmentAndOnlyItsDigestIsStored() {
        String email = "pessoa@example.test";
        User user = new User();
        user.setEmail(email);
        ReflectionTestUtils.setField(auth, "frontendUrl", "https://filmes.example.test/");
        when(users.findByEmailIgnoreCase(email)).thenReturn(Optional.of(user));
        assertTrue(auth.forgotPassword(email).isSuccess());

        var stored = ArgumentCaptor.forClass(PasswordResetToken.class);
        verify(tokens).save(stored.capture());
        var mail = ArgumentCaptor.forClass(PasswordResetEvent.class);
        verify(events).publishEvent(mail.capture());
        String url = mail.getValue().resetLink();
        assertTrue(url.startsWith("https://filmes.example.test/recuperar-senha#token="));
        String code = url.substring(url.indexOf("#token=") + 7);
        PasswordResetToken record = stored.getValue();
        record.setId(12L);
        assertNotEquals(code, record.getToken());
        assertThrows(ResourceNotFoundException.class, () -> auth.resetPassword(record.getToken(), "nova-senha"));

        when(tokens.findByToken(record.getToken())).thenReturn(Optional.of(record));
        when(tokens.consume(12L)).thenReturn(1, 0);
        when(encoder.encode("nova-senha")).thenReturn("senha-armazenada");
        assertTrue(auth.resetPassword(code, "nova-senha").isSuccess());
        assertEquals("senha-armazenada", user.getPassword());
        assertThrows(ResourceNotFoundException.class, () -> auth.resetPassword(code, "segunda-tentativa"));
        verify(users, times(1)).save(user);
    }

    @Test
    void existingLinksStillWorkWithinTheirOriginalLifetime() {
        String code = UUID.randomUUID().toString();
        var record = new PasswordResetToken(code, new User(), 20);
        record.setId(7L);
        when(tokens.findByToken(anyString())).thenAnswer(call ->
                code.equals(call.getArgument(0)) ? Optional.of(record) : Optional.empty());
        when(tokens.consume(7L)).thenReturn(1);
        assertTrue(auth.resetPassword(code, "nova-senha").isSuccess());
        verify(users).save(record.getUser());
    }

    @Test
    void expiredLinksCannotChangePasswords() {
        String code = UUID.randomUUID().toString();
        var record = new PasswordResetToken(code, new User(), -1);
        when(tokens.findByToken(anyString())).thenAnswer(call ->
                code.equals(call.getArgument(0)) ? Optional.of(record) : Optional.empty());
        assertThrows(ResourceNotFoundException.class, () -> auth.resetPassword(code, "nova-senha"));
        verifyNoInteractions(users, encoder);
    }

    @Test
    void unknownAccountAlsoGetsAGenericSuccessResponse() {
        assertTrue(auth.forgotPassword("pessoa@example.test").isSuccess());
        verifyNoInteractions(tokens, events);
    }

    @Test
    void passwordChecksAlsoApplyOnServer() {
        String code = UUID.randomUUID().toString();
        for (String password : new String[]{null, "       ", "curta", "ç".repeat(37)}) {
            assertThrows(IllegalArgumentException.class, () -> auth.resetPassword(code, password));
            var dto = new AuthDTO();
            dto.setEmail("pessoa@example.test");
            dto.setPassword(password);
            assertThrows(IllegalArgumentException.class, () -> auth.register(dto));
        }
        verifyNoInteractions(users, tokens, events, encoder);
    }
}
