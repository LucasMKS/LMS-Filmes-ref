package com.lucasm.lmsfilmes;

import com.lucasm.lmsfilmes.core.security.*;
import com.lucasm.lmsfilmes.modules.auth.service.CustomUserDetailsService;
import com.lucasm.lmsfilmes.modules.notification.controller.NotificationController;
import com.lucasm.lmsfilmes.modules.notification.scheduler.MediaNotificationScheduler;
import com.lucasm.lmsfilmes.modules.notification.service.SseEmitterManager;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;

import java.util.Map;
import java.util.Set;

import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(NotificationController.class)
@Import({SecurityConfig.class, JWTAuthFilter.class})
class NotificationTest {
    @Autowired MockMvc mvc;
    @MockBean SseEmitterManager events;
    @MockBean JWTUtils jwtUtils;
    @MockBean CustomUserDetailsService users;

    @Test void onlyAdministratorsCanPublish() throws Exception {
        for (String prefix : new String[]{"","/lms-favorite","/lmsfavorite"}) {
            String route = prefix + "/notifications/broadcast";
            mvc.perform(post(route).with(user("normal")).contentType("application/json").content("{}"))
                    .andExpect(status().isForbidden());
            mvc.perform(post(route).with(user("admin").roles("ADMIN")).contentType("application/json").content("{}"))
                    .andExpect(status().isOk());
        }
        verify(events,times(3)).broadcast(eq("NOTIFICATION"),any());
    }

    @Test void scheduledDrawContainsOnlyARandomNumber() {
        new MediaNotificationScheduler(events).suggestDailyMovie();
        verify(events).broadcast(eq("POPCORN_SESSION"), argThat(value -> value instanceof Map<?,?> map
                && map.keySet().equals(Set.of("draw")) && map.get("draw") instanceof Double draw
                && draw >= 0 && draw < 1));
    }
}
