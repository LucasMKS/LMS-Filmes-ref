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
import org.springframework.security.core.userdetails.User;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;

import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(RecommendationController.class)
@Import({SecurityConfig.class, JWTAuthFilter.class})
class ProfilePreferencesHttpTest {
    // O Nginx retira o prefixo /api/ antes de encaminhar a requisição.
    private static final String PATH = "/rate/preferences";
    @Autowired MockMvc mvc;
    @MockBean RecommendationPreferences preferences;
    @MockBean RecommendationService recommendations;
    @MockBean JWTUtils jwt;
    @MockBean CustomUserDetailsService users;

    @Test void authenticatedAccountCanLoadAndSaveSettings() throws Exception {
        var email = "perfil@example.org";
        var account = User.withUsername(email).password("unused").roles("USER").build();
        when(jwt.extractUsername("test")).thenReturn(email);
        when(users.loadUserByUsername(email)).thenReturn(account);
        when(jwt.isTokenValid("test",account)).thenReturn(true);
        when(preferences.profile(email)).thenReturn(ProfileSettings.DEFAULT);
        var changed = new ProfileSettings(List.of(16),true,false,true);
        when(preferences.profile(email,changed)).thenReturn(changed);

        mvc.perform(get(PATH).header("Authorization","Bearer test"))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control","no-store"))
                .andExpect(jsonPath("$.hiddenGenres").isEmpty())
                .andExpect(jsonPath("$.hideRated").value(false))
                .andExpect(jsonPath("$.hideHighlights").value(false))
                .andExpect(jsonPath("$.reduceMotion").value(false));

        mvc.perform(put(PATH).header("Authorization","Bearer test").contentType("application/json").content("""
                {"hiddenGenres":[16],"hideRated":true,"hideHighlights":false,"reduceMotion":true}
                """))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control","no-store"))
                .andExpect(jsonPath("$.hiddenGenres[0]").value(16))
                .andExpect(jsonPath("$.reduceMotion").value(true));
        verify(preferences).profile(email,changed);
    }

    @Test void preferencesStayPrivate() throws Exception {
        mvc.perform(get(PATH)).andExpect(status().isForbidden());
        mvc.perform(put(PATH).contentType("application/json").content("{}")).andExpect(status().isForbidden());
        verifyNoInteractions(preferences);
    }
}
