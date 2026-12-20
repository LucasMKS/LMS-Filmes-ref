package com.lucasm.lmsfilmes.modules.auth.controller;

import com.lucasm.lmsfilmes.modules.auth.dto.ApiResponseDTO;
import com.lucasm.lmsfilmes.modules.auth.dto.AuthDTO;
import com.lucasm.lmsfilmes.modules.auth.dto.AuthResponseDTO;
import com.lucasm.lmsfilmes.modules.auth.dto.ResetPasswordDTO;
import com.lucasm.lmsfilmes.modules.auth.service.AuthService;
import com.lucasm.lmsfilmes.core.security.JWTUtils;
import com.lucasm.lmsfilmes.core.security.WebSession;
import com.lucasm.lmsfilmes.core.security.LoginLimits;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping({"/auth", "/lms-filmes/auth", "/lmsfilmes/auth"})
@RequiredArgsConstructor
public class AuthController {

    private final AuthService authService;

    private final JWTUtils jwt;
    private final LoginLimits limits;

    record WebUser(Long id, String name, String email, String nickname, String role, String message) {}

    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody AuthDTO dto, HttpServletRequest request) {
        if (!limits.allow("login", request.getRemoteAddr(), dto.getEmail() == null || dto.getEmail().isBlank()
                ? dto.getNickname() : dto.getEmail())) return limited();
        return signedIn(authService.login(dto), request);
    }

    @PostMapping("/register")
    public ResponseEntity<?> register(@RequestBody AuthDTO dto, HttpServletRequest request) {
        if (!limits.allow("register", request.getRemoteAddr(), dto.getEmail())) return limited();
        return signedIn(authService.register(dto), request);
    }

    private ResponseEntity<?> signedIn(AuthResponseDTO result, HttpServletRequest request) {
        if (!WebSession.START.equals(request.getHeader(WebSession.HEADER))) {
            // Clientes de integração continuam usando Authorization: Bearer.
            return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(result);
        }
        var user = new WebUser(result.getId(), result.getName(), result.getEmail(), result.getNickname(),
                result.getRole(), result.getMessage());
        return ResponseEntity.ok().headers(WebSession.open(result.getToken(), jwt)).body(user);
    }

    record PreviousAccount(Long id) {}

    @PostMapping(value="/session/migrate", headers=WebSession.HEADER+"="+WebSession.START)
    public ResponseEntity<?> migrate(@CookieValue(value="auth_token", required=false) String legacy,
                                      @RequestBody PreviousAccount previous, HttpServletRequest request) {
        if (legacy == null || WebSession.cookie(request) != null) return ResponseEntity.status(401).build();
        try {
            var claims = jwt.verifySession(legacy);
            if (previous.id() == null || !previous.id().toString().equals(String.valueOf(claims.get("id")))
                    || claims.getId() != null) return ResponseEntity.status(401).build();
            String upgraded = jwt.migrateSession(claims);
            return ResponseEntity.ok().headers(WebSession.open(upgraded, jwt))
                    .body(new WebUser(previous.id(), claims.get("name",String.class),
                            claims.getSubject(), claims.get("nickname",String.class), claims.get("role",String.class), null));
        } catch (io.jsonwebtoken.JwtException | IllegalArgumentException invalid) {
            return ResponseEntity.status(401).build();
        }
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(@RequestHeader(WebSession.HEADER) String marker,
                                       HttpServletRequest request) {
        String token = WebSession.cookie(request);
        if (token != null) {
            try {
                if (!marker.equals(jwt.verifySession(token).getId())) return ResponseEntity.status(409).build();
            } catch (io.jsonwebtoken.JwtException | IllegalArgumentException expired) {
                // Uma sessão vencida também pode ser apagada.
            }
        }
        return ResponseEntity.noContent().headers(WebSession.clear()).build();
    }

    @PostMapping("/forgot-password")
    public ResponseEntity<?> forgotPassword(@RequestBody Map<String, String> payload, HttpServletRequest request) {
        String email = payload.get("email");
        if (!limits.allow("forgot", request.getRemoteAddr(), email)) return limited();
        return ResponseEntity.ok(authService.forgotPassword(email));
    }

    @PostMapping("/reset-password")
    public ResponseEntity<?> resetPassword(@RequestBody ResetPasswordDTO dto, HttpServletRequest request) {
        if (!limits.allow("reset", request.getRemoteAddr(), null)) return limited();
        return ResponseEntity.ok(authService.resetPassword(dto.getToken(), dto.getNewPassword()));
    }

    private ResponseEntity<ApiResponseDTO> limited() {
        return ResponseEntity.status(429).header("Retry-After","60").build();
    }
}
