package com.lucasm.lmsfilmes;

import org.junit.jupiter.api.Test;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.env.MapPropertySource;
import org.springframework.core.env.MutablePropertySources;
import org.springframework.core.env.PropertySourcesPropertyResolver;
import org.springframework.core.io.ClassPathResource;

import java.io.IOException;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class RuntimeConfigurationTest {
    // Isola o teste do .env, das variáveis da máquina e das credenciais do CI.
    private PropertySourcesPropertyResolver config(Map<String, Object> environment) throws IOException {
        var sources = new MutablePropertySources();
        sources.addLast(new MapPropertySource("test", environment));
        new YamlPropertySourceLoader().load("config", new ClassPathResource("application.yml"))
                .forEach(sources::addLast);
        return new PropertySourcesPropertyResolver(sources);
    }

    @Test void noBundledDatabasePasswordOrSessionSecret() throws IOException {
        var empty = config(Map.of());
        assertThrows(IllegalArgumentException.class, () -> empty.getRequiredProperty("spring.datasource.password"));
        assertThrows(IllegalArgumentException.class, () -> empty.getRequiredProperty("jwt.auth.secret"));
    }

    @Test void supportsComposeAndLocalDatabaseSettings() throws IOException {
        var compose = config(Map.of("POSTGRES_PASS", "compose-test", "JWT_SECRET", "test-session",
                "INTERNAL_SYNC_KEY", "test-sync"));
        assertEquals("compose-test", compose.getRequiredProperty("spring.datasource.password"));
        assertEquals("test-session", compose.getRequiredProperty("jwt.auth.secret"));
        assertEquals("test-sync", compose.getRequiredProperty("app.internal-sync-key"));
        var local = config(Map.of("POSTGRES_PASSWORD", "local-test"));
        assertEquals("local-test", local.getRequiredProperty("spring.datasource.password"));
    }
}
