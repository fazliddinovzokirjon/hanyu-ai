package uz.hanyu.config;

import com.nimbusds.jose.jwk.source.ImmutableSecret;
import java.security.SecureRandom;
import java.time.Clock;
import java.util.Base64;
import java.util.List;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtClaimValidator;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtIssuerValidator;
import org.springframework.security.oauth2.jwt.JwtTimestampValidator;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;

/** HS256 JWT encoder/decoder built on Spring Security's Nimbus integration. */
@Configuration
public class JwtConfig {

    private static final Logger log = LoggerFactory.getLogger(JwtConfig.class);
    static final int MIN_KEY_BYTES = 32;
    public static final String TOKEN_TYPE_CLAIM = "typ";
    public static final String ACCESS_TOKEN_TYPE = "access";

    @Bean
    SecretKey jwtSigningKey(AuthProperties props) {
        if (props.requireJwtSecret() && (props.jwtSecret() == null || props.jwtSecret().isBlank())) {
            throw new IllegalStateException("JWT_SECRET is required in this profile");
        }
        return signingKey(props.jwtSecret());
    }

    static SecretKey signingKey(String base64Secret) {
        byte[] key;
        if (base64Secret == null || base64Secret.isBlank()) {
            key = new byte[MIN_KEY_BYTES];
            new SecureRandom().nextBytes(key);
            log.warn("hanyu.auth.jwt-secret (JWT_SECRET) is not set: using a random key for this process. "
                + "Access tokens will not survive a restart. Never run production like this.");
        } else {
            try {
                key = Base64.getDecoder().decode(base64Secret.trim());
            } catch (IllegalArgumentException e) {
                throw new IllegalStateException("JWT_SECRET must be base64-encoded", e);
            }
            if (key.length < MIN_KEY_BYTES) {
                throw new IllegalStateException("JWT_SECRET must decode to at least " + MIN_KEY_BYTES + " bytes");
            }
        }
        return new SecretKeySpec(key, "HmacSHA256");
    }

    @Bean
    JwtEncoder jwtEncoder(SecretKey jwtSigningKey) {
        return new NimbusJwtEncoder(new ImmutableSecret<>(jwtSigningKey));
    }

    @Bean
    JwtDecoder jwtDecoder(SecretKey jwtSigningKey, AuthProperties props, Clock clock) {
        NimbusJwtDecoder decoder = NimbusJwtDecoder.withSecretKey(jwtSigningKey).macAlgorithm(MacAlgorithm.HS256).build();
        JwtTimestampValidator timestamps = new JwtTimestampValidator(java.time.Duration.ofSeconds(30));
        timestamps.setClock(clock);
        OAuth2TokenValidator<Jwt> validator = new DelegatingOAuth2TokenValidator<>(List.of(
            timestamps,
            new JwtIssuerValidator(props.issuer()),
            new JwtClaimValidator<String>(TOKEN_TYPE_CLAIM, ACCESS_TOKEN_TYPE::equals),
            JwtConfig::requireSubject));
        decoder.setJwtValidator(validator);
        return decoder;
    }

    private static OAuth2TokenValidatorResult requireSubject(Jwt jwt) {
        String sub = jwt.getSubject();
        try {
            java.util.UUID.fromString(sub);
            return OAuth2TokenValidatorResult.success();
        } catch (RuntimeException e) {
            return OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token", "Invalid subject", null));
        }
    }
}
