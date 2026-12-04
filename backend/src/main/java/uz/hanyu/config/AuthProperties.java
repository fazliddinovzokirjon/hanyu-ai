package uz.hanyu.config;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Authentication settings bound from {@code hanyu.auth.*}.
 *
 * @param jwtSecret        base64-encoded HMAC key (≥ 32 bytes). Required in the prod profile;
 *                         when blank in dev, a random per-process key is generated.
 * @param issuer           JWT {@code iss} claim
 * @param accessTokenTtl   lifetime of access tokens (kept in browser memory only)
 * @param refreshTokenTtl  lifetime of refresh tokens (HttpOnly cookie, rotated on use)
 * @param requireJwtSecret fail startup when jwtSecret is blank (true in the prod profile)
 * @param bcryptStrength   BCrypt cost factor (production: 12; tests use 4 for speed)
 * @param rotationGrace    window in which a just-rotated refresh token is answered with
 *                         REFRESH_CONFLICT (concurrent tabs) instead of being treated as reuse
 */
@ConfigurationProperties(prefix = "hanyu.auth")
public record AuthProperties(
    String jwtSecret,
    @DefaultValue("hanyu-ai") String issuer,
    @DefaultValue("15m") Duration accessTokenTtl,
    @DefaultValue("30d") Duration refreshTokenTtl,
    @DefaultValue("30s") Duration rotationGrace,
    @DefaultValue("12") int bcryptStrength,
    @DefaultValue("false") boolean requireJwtSecret,
    @DefaultValue Cookie cookie) {

    public AuthProperties {
        if (bcryptStrength < 4 || bcryptStrength > 31) {
            throw new IllegalArgumentException("bcryptStrength must be between 4 and 31");
        }
    }


    /** Refresh-token cookie. {@code secure} must stay true outside local plain-HTTP debugging. */
    public record Cookie(
        @DefaultValue("hanyu_rt") String name,
        @DefaultValue("true") boolean secure,
        @DefaultValue("Strict") String sameSite,
        @DefaultValue("/api/v1/auth") String path) {
    }
}
