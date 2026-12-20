package com.lucasm.lmsfilmes.core.security;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.web.util.WebUtils;

import java.time.Duration;
import java.time.Instant;

public final class WebSession {
    public static final String HEADER = "X-LMS-Session";
    public static final String START = "start";
    private static final String TOKEN = "__Host-lms_session";
    private static final String MARKER = "__Host-lms_sid";

    private WebSession() {}

    public static String cookie(HttpServletRequest request) {
        Cookie cookie = WebUtils.getCookie(request, TOKEN);
        return cookie == null ? null : cookie.getValue();
    }

    public static HttpHeaders open(String token, JWTUtils jwt) {
        var claims = jwt.verifySession(token);
        Duration remaining = Duration.between(Instant.now(), claims.getExpiration().toInstant());
        if (claims.getId() == null || remaining.isNegative()) throw new IllegalArgumentException("Sessão inválida");
        return cookies(token, claims.getId(), remaining);
    }

    public static HttpHeaders clear() {
        return cookies("", "", Duration.ZERO);
    }

    private static HttpHeaders cookies(String token, String marker, Duration ttl) {
        HttpHeaders headers = new HttpHeaders();
        headers.setCacheControl("no-store");
        headers.add(HttpHeaders.SET_COOKIE, cookie(TOKEN, token, ttl, true));
        headers.add(HttpHeaders.SET_COOKIE, cookie(MARKER, marker, ttl, false));
        headers.add(HttpHeaders.SET_COOKIE, cookie("auth_token", "", Duration.ZERO, true));
        return headers;
    }

    private static String cookie(String name, String value, Duration ttl, boolean httpOnly) {
        return ResponseCookie.from(name, value).path("/").secure(true).sameSite("Lax")
                .httpOnly(httpOnly).maxAge(ttl).build().toString();
    }
}
