package com.lucasm.lmsfilmes;

import com.lucasm.lmsfilmes.core.config.CorsConfig;
import com.lucasm.lmsfilmes.core.security.*;
import com.lucasm.lmsfilmes.modules.auth.controller.AuthController;
import com.lucasm.lmsfilmes.modules.auth.dto.AuthResponseDTO;
import com.lucasm.lmsfilmes.modules.auth.service.AuthService;
import com.lucasm.lmsfilmes.modules.auth.service.CustomUserDetailsService;
import com.lucasm.lmsfilmes.modules.rating.controller.RecommendationController;
import com.lucasm.lmsfilmes.modules.rating.dto.ProfileSettings;
import com.lucasm.lmsfilmes.modules.rating.service.RecommendationPreferences;
import com.lucasm.lmsfilmes.modules.rating.service.RecommendationService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.autoconfigure.data.redis.RedisAutoConfiguration;
import org.springframework.boot.autoconfigure.jdbc.DataSourceAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.security.core.userdetails.User;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@EnabledIfEnvironmentVariable(named = "LMS_BROWSER_TESTS", matches = "true")
@SpringBootTest(classes = BrowserSessionTest.App.class, webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"server.address=127.0.0.1", "spring.config.name=browser-test",
                "cors.allowed-origins=http://127.0.0.1:4199",
                "jwt.auth.secret=only-for-browser-tests-12345678901234567890123456789012345678901234"})
class BrowserSessionTest {
    @Configuration
    @EnableAutoConfiguration(exclude = {DataSourceAutoConfiguration.class, RedisAutoConfiguration.class})
    @Import({AuthController.class, RecommendationController.class, SecurityConfig.class, CorsConfig.class,
             LoginLimits.class, JWTUtils.class, JWTAuthFilter.class})
    static class App {}

    @LocalServerPort int port;
    @Autowired JWTUtils jwt;
    @MockitoBean AuthService auth;
    @MockitoBean CustomUserDetailsService users;
    @MockitoBean RecommendationPreferences preferences;
    @MockitoBean RecommendationService recommendations;

    @Test void browserThroughApiProxy(@TempDir Path tempDir) throws Exception {
        String email = "browser@example.org";
        var account = User.withUsername(email).password("unused").roles("USER").build();
        when(users.loadUserByUsername(email)).thenReturn(account);
        when(auth.login(argThat(dto -> dto != null && email.equals(dto.getEmail()) && "test-only".equals(dto.getPassword()))))
                .thenReturn(AuthResponseDTO.builder().id(7L).email(email).name("Teste").nickname("Teste")
                        .token(jwt.generateToken(account,7L,"Teste","Teste","USER")).build());
        when(preferences.profile(email)).thenReturn(ProfileSettings.DEFAULT);
        when(preferences.profile(eq(email),any())).thenAnswer(call -> call.getArgument(1));

        // O Surefire reserva os canais nativos da JVM para o protocolo de testes.
        Path log = tempDir.resolve("browser.log");
        Process test = new ProcessBuilder("node", "tests/session.integration.mjs", String.valueOf(port))
                .directory(Path.of("../frontend").toFile())
                .redirectErrorStream(true)
                .redirectOutput(log.toFile())
                .start();
        try {
            test.getOutputStream().close();
            assertTrue(test.waitFor(90, TimeUnit.SECONDS), "O teste de navegador excedeu 90 segundos");
            assertEquals(0, test.exitValue(), Files.readString(log));
            verify(preferences).profile(eq(email),any());
        } finally {
            if (test.isAlive()) test.destroyForcibly().waitFor(5, TimeUnit.SECONDS);
        }
    }
}
