package com.lucasm.lmsfilmes.core.security;

import org.springframework.stereotype.Component;

import java.time.Clock;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/** Contadores por instância. Os aliases da mesma operação usam o mesmo limite. */
@Component
public class LoginLimits {
    private record Window(long start, int count) {}
    private final Map<String, Window> counters = new HashMap<>();
    private final Clock clock;
    private static final long MINUTE = 60_000;
    private long nextCleanup;

    public LoginLimits() { this(Clock.systemUTC()); }
    LoginLimits(Clock clock) { this.clock = clock; }

    public synchronized boolean allow(String operation, String address, String account) {
        long now = clock.millis();
        if (now >= nextCleanup) {
            counters.values().removeIf(w -> now - w.start() >= MINUTE);
            nextCleanup = now + MINUTE;
        }
        // Aceita IPs compartilhados. Não utiliza cabeçalhos de encaminhamento enviados pelo cliente.
        if (!take(operation + ":ip:" + address, 60, now)) return false;
        if (account == null || account.isBlank()) return true;
        int limit = "login".equals(operation) ? 10 : 3;
        String key = account.length() > 320 ? "oversize" : account.strip().toLowerCase(Locale.ROOT);
        return take(operation + ":account:" + key, limit, now);
    }

    private boolean take(String key, int limit, long now) {
        Window current = counters.get(key);
        if (current == null && counters.size() >= 4096) return false;
        if (current == null || now - current.start() >= MINUTE) current = new Window(now, 0);
        if (current.count() >= limit) return false;
        counters.put(key, new Window(current.start(), current.count()+1));
        return true;
    }
}
