package uz.hanyu.ratelimit;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.web.filter.OncePerRequestFilter;
import uz.hanyu.common.ApiProblem;
import uz.hanyu.common.ErrorCode;

/**
 * Applies per-endpoint and per-principal limits to {@code /api/**}. Registered inside the
 * security chain after bearer-token authentication so the user id is known.
 * Not a Spring bean on purpose (avoids double registration as a servlet filter).
 */
public class RateLimitFilter extends OncePerRequestFilter {

    private final RateLimiter limiter;
    private final RateLimitProperties props;
    private final ObjectMapper objectMapper;

    public RateLimitFilter(RateLimiter limiter, RateLimitProperties props, ObjectMapper objectMapper) {
        this.limiter = limiter;
        this.props = props;
        this.objectMapper = objectMapper;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !request.getRequestURI().startsWith("/api/") || "OPTIONS".equals(request.getMethod());
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String ip = request.getRemoteAddr();
        String path = request.getRequestURI();
        boolean post = "POST".equals(request.getMethod());

        RateLimiter.Decision decision;
        if (post && path.equals("/api/v1/auth/login")) {
            decision = limiter.tryConsume("login-ip", props.loginPerIp(), ip);
        } else if (post && path.equals("/api/v1/auth/register")) {
            decision = limiter.tryConsume("register-ip", props.registerPerIp(), ip);
        } else if (post && path.equals("/api/v1/auth/refresh")) {
            decision = limiter.tryConsume("refresh-ip", props.refreshPerIp(), ip);
        } else {
            Authentication auth = SecurityContextHolder.getContext().getAuthentication();
            decision = auth instanceof JwtAuthenticationToken jwt
                ? limiter.tryConsume("api-user", props.apiPerUser(), jwt.getToken().getSubject())
                : limiter.tryConsume("api-ip", props.apiPerIp(), ip);
        }

        if (decision.allowed()) {
            chain.doFilter(request, response);
            return;
        }
        writeTooManyRequests(response, decision.retryAfterSeconds(), objectMapper);
    }

    static void writeTooManyRequests(HttpServletResponse response, long retryAfter, ObjectMapper mapper) throws IOException {
        response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
        response.setHeader(HttpHeaders.RETRY_AFTER, Long.toString(retryAfter));
        response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
        mapper.writeValue(response.getOutputStream(),
            ApiProblem.of(HttpStatus.TOO_MANY_REQUESTS, ErrorCode.RATE_LIMITED, "Too many requests"));
    }
}
