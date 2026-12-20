package com.lucasm.lmsfilmes.core.security;

import com.lucasm.lmsfilmes.modules.auth.service.CustomUserDetailsService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

@Component
@RequiredArgsConstructor
public class JWTAuthFilter extends OncePerRequestFilter {

    private final JWTUtils jwtUtils;
    private final CustomUserDetailsService userDetailsService;

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {

        String authorization = request.getHeader("Authorization");
        String session = request.getHeader(WebSession.HEADER);
        boolean browser = authorization == null;
        // O cookie sozinho não autentica requisições. Catálogo e SSE públicos
        // continuam sem consultas de usuário mesmo com uma sessão ativa.
        String jwt = browser
                ? (session == null || WebSession.START.equals(session) ? null : WebSession.cookie(request))
                : (authorization.startsWith("Bearer ") ? authorization.substring(7) : null);
        if (jwt == null || SecurityContextHolder.getContext().getAuthentication() != null) {
            filterChain.doFilter(request, response);
            return;
        }
        try {
            var claims = jwtUtils.verifySession(jwt);
            if (!browser || session.equals(claims.getId())) {
                UserDetails userDetails = userDetailsService.loadUserByUsername(claims.getSubject());
                if (claims.getSubject().equalsIgnoreCase(userDetails.getUsername())
                        && userDetails.isEnabled() && userDetails.isAccountNonLocked()
                        && userDetails.isAccountNonExpired() && userDetails.isCredentialsNonExpired()) {
                    UsernamePasswordAuthenticationToken authToken = new UsernamePasswordAuthenticationToken(
                            userDetails,
                            null,
                            userDetails.getAuthorities()
                    );
                    authToken.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
                    SecurityContextHolder.getContext().setAuthentication(authToken);
                }
            }
        } catch (io.jsonwebtoken.JwtException | IllegalArgumentException |
                 org.springframework.security.core.userdetails.UsernameNotFoundException ignored) {
            // Token inválido ou expirado - segue como anônimo
        }

        filterChain.doFilter(request, response);
    }
}
