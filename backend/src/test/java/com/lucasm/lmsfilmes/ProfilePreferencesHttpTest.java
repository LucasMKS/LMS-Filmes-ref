package com.lucasm.lmsfilmes;

import com.lucasm.lmsfilmes.core.security.JWTAuthFilter;
import com.lucasm.lmsfilmes.core.security.JWTUtils;
import com.lucasm.lmsfilmes.core.security.SecurityConfig;
import com.lucasm.lmsfilmes.modules.auth.service.CustomUserDetailsService;
import com.lucasm.lmsfilmes.modules.rating.controller.RecommendationController;
import com.lucasm.lmsfilmes.modules.rating.dto.ProfileSettings;
import com.lucasm.lmsfilmes.modules.rating.service.RecommendationPreferences;
import com.lucasm.lmsfilmes.modules.rating.service.RecommendationService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import com.lucasm.lmsfilmes.modules.auth.controller.AuthController;
import com.lucasm.lmsfilmes.modules.auth.dto.AuthResponseDTO;
import com.lucasm.lmsfilmes.modules.auth.service.AuthService;
import com.lucasm.lmsfilmes.core.security.LoginLimits;
import com.lucasm.lmsfilmes.core.config.CorsConfig;
import jakarta.servlet.http.Cookie;
import org.springframework.security.core.userdetails.User;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;

import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(controllers = {RecommendationController.class, AuthController.class},
        properties = {"jwt.auth.secret=integration-only-12345678901234567890123456789012345678901234567890",
                "cors.allowed-origins=https://app.example.org"})
@Import({SecurityConfig.class, JWTAuthFilter.class, JWTUtils.class, LoginLimits.class, CorsConfig.class})
class ProfilePreferencesHttpTest {
    // O Nginx retira o prefixo /api/ antes de encaminhar a requisição.
    private static final String PATH = "/rate/preferences";
    @Autowired MockMvc mvc;
    @MockBean RecommendationPreferences preferences;
    @MockBean RecommendationService recommendations;
    @Autowired JWTUtils jwt;
    @MockBean AuthService auth;
    @MockBean CustomUserDetailsService users;

    @Test void authenticatedAccountCanLoadAndSaveSettings() throws Exception {
        var email = "perfil@example.org";
        var account = User.withUsername(email).password("unused").roles("USER").build();
        String bearer = jwt.generateToken(account,7L,"Perfil","teste","USER");
        when(users.loadUserByUsername(email)).thenReturn(account);
        when(preferences.profile(email)).thenReturn(ProfileSettings.DEFAULT);
        var changed = new ProfileSettings(List.of(16),true,false,true);
        when(preferences.profile(email,changed)).thenReturn(changed);

        mvc.perform(get(PATH).header("Authorization","Bearer "+bearer))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control","no-store"))
                .andExpect(jsonPath("$.hiddenGenres").isEmpty())
                .andExpect(jsonPath("$.hideRated").value(false))
                .andExpect(jsonPath("$.hideHighlights").value(false))
                .andExpect(jsonPath("$.reduceMotion").value(false));

        mvc.perform(put(PATH).header("Authorization","Bearer "+bearer).contentType("application/json").content("""
                {"hiddenGenres":[16],"hideRated":true,"hideHighlights":false,"reduceMotion":true}
                """))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control","no-store"))
                .andExpect(jsonPath("$.hiddenGenres[0]").value(16))
                .andExpect(jsonPath("$.reduceMotion").value(true));
        verify(preferences).profile(email,changed);
    }

    @Test void preferencesStayPrivate() throws Exception {
        mvc.perform(get(PATH)).andExpect(status().isUnauthorized());
        mvc.perform(put(PATH).contentType("application/json").content("{}")).andExpect(status().isUnauthorized());
        verifyNoInteractions(preferences);
    }

    @Test void webSessionProtectsBothReadingAndWriting() throws Exception {
        String email = "browser@example.org";
        var account = User.withUsername(email).password("unused").roles("USER").build();
        when(users.loadUserByUsername(email)).thenReturn(account);
        when(preferences.profile(email)).thenReturn(ProfileSettings.DEFAULT);
        String token = jwt.generateToken(account,7L,"Perfil","teste","USER");
        when(auth.login(any())).thenReturn(AuthResponseDTO.builder().id(7L).email(email).token(token).build());
        var login = mvc.perform(post("/auth/login").header("X-LMS-Session","start")
                        .contentType("application/json").content("{}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.id").value(7))
                .andExpect(jsonPath("$.token").doesNotExist()).andExpect(jsonPath("$.refreshToken").doesNotExist())
                .andExpect(header().string("Cache-Control","no-store"))
                .andExpect(cookie().httpOnly("__Host-lms_session",true))
                .andExpect(cookie().secure("__Host-lms_session",true))
                .andExpect(cookie().path("__Host-lms_session","/"))
                .andExpect(cookie().attribute("__Host-lms_session","SameSite","Lax"))
                .andExpect(cookie().httpOnly("__Host-lms_sid",false))
                .andReturn().getResponse();
        Cookie session = login.getCookie("__Host-lms_session");
        String marker = login.getCookie("__Host-lms_sid").getValue();
        mvc.perform(get(PATH).cookie(session)).andExpect(status().isUnauthorized());
        mvc.perform(get(PATH).header("X-LMS-Session",marker)).andExpect(status().isUnauthorized());
        mvc.perform(put(PATH).cookie(session).header("X-LMS-Session","old").contentType("application/json").content("{}"))
                .andExpect(status().isUnauthorized());
        verifyNoInteractions(preferences,users);
        mvc.perform(get(PATH).cookie(session).header("X-LMS-Session",marker))
                .andExpect(status().isOk()).andExpect(jsonPath("$.hideRated").value(false));
        mvc.perform(put(PATH).cookie(session).header("X-LMS-Session",marker)
                        .contentType("application/json").content("{\"hiddenGenres\":[],\"hideRated\":false,\"hideHighlights\":false,\"reduceMotion\":false}"))
                .andExpect(status().isOk());
        mvc.perform(post("/auth/logout").cookie(session).header("X-LMS-Session","old"))
                .andExpect(status().isConflict()).andExpect(header().doesNotExist("Set-Cookie"));
        mvc.perform(post("/auth/logout").cookie(session).header("X-LMS-Session",marker))
                .andExpect(status().isNoContent()).andExpect(cookie().maxAge("__Host-lms_session",0))
                .andExpect(cookie().maxAge("__Host-lms_sid",0));
    }

    @Test void originsAndRateLimitsCoverAliases() throws Exception {
        mvc.perform(options(PATH).header("Origin","https://app.example.org")
                .header("Access-Control-Request-Method","PUT").header("Access-Control-Request-Headers","X-LMS-Session"))
                .andExpect(status().isOk()).andExpect(header().string("Access-Control-Allow-Origin","https://app.example.org"));
        mvc.perform(options(PATH).header("Origin","https://other.example.org")
                .header("Access-Control-Request-Method","PUT").header("Access-Control-Request-Headers","X-LMS-Session"))
                .andExpect(status().isForbidden());
        for (String prefix : new String[]{"","/lmsfilmes","/lms-filmes"}) {
            mvc.perform(post(prefix+"/auth/forgot-password").contentType("application/json")
                    .content("{\"email\":\"Pessoa@example.org\"}")).andExpect(status().isOk());
        }
        mvc.perform(post("/auth/forgot-password").contentType("application/json")
                        .content("{\"email\":\"pessoa@example.org\"}"))
                .andExpect(status().isTooManyRequests()).andExpect(header().string("Retry-After","60"));
        verify(auth,times(3)).forgotPassword(any());
    }

    @Test void migrateOnlyMatchingLegacyAccountWithoutExtendingExpiration() throws Exception {
        String key = "integration-only-12345678901234567890123456789012345678901234567890";
        var end = java.time.Instant.now().plusSeconds(600).truncatedTo(java.time.temporal.ChronoUnit.SECONDS);
        String old = io.jsonwebtoken.Jwts.builder().subject("legacy@example.org")
                .claim("id",7L).claim("name","Pessoa").claim("role","USER")
                .expiration(java.util.Date.from(end))
                .signWith(io.jsonwebtoken.security.Keys.hmacShaKeyFor(key.getBytes(java.nio.charset.StandardCharsets.UTF_8)))
                .compact();
        var cookie = new Cookie("auth_token",old);
        mvc.perform(post("/auth/session/migrate").header("X-LMS-Session","start").cookie(cookie)
                        .contentType("application/json").content("{\"id\":8}"))
                .andExpect(status().isUnauthorized()).andExpect(header().doesNotExist("Set-Cookie"));
        var migrated = mvc.perform(post("/auth/session/migrate").header("X-LMS-Session","start").cookie(cookie)
                        .contentType("application/json").content("{\"id\":7}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.token").doesNotExist())
                .andExpect(cookie().maxAge("auth_token",0)).andExpect(cookie().httpOnly("__Host-lms_session",true))
                .andReturn().getResponse();
        var renewed = jwt.verifySession(migrated.getCookie("__Host-lms_session").getValue());
        org.junit.jupiter.api.Assertions.assertEquals(end,renewed.getExpiration().toInstant());
        org.junit.jupiter.api.Assertions.assertEquals(renewed.getId(),migrated.getCookie("__Host-lms_sid").getValue());
    }

    @Test void integrationLoginKeepsBearerContract() throws Exception {
        when(auth.login(any())).thenReturn(AuthResponseDTO.builder().id(7L).token("integration-only").build());
        mvc.perform(post("/lms-filmes/auth/login").contentType("application/json").content("{}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.token").value("integration-only"))
                .andExpect(header().doesNotExist("Set-Cookie"));
    }
}
