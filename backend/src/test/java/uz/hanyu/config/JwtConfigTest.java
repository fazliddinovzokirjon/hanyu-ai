package uz.hanyu.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.Base64;
import org.junit.jupiter.api.Test;

class JwtConfigTest {

    @Test
    void rejectsShortOrNonBase64Secrets() {
        String shortKey = Base64.getEncoder().encodeToString(new byte[16]);
        assertThatThrownBy(() -> JwtConfig.signingKey(shortKey)).hasMessageContaining("32 bytes");
        assertThatThrownBy(() -> JwtConfig.signingKey("not base64 !!")).hasMessageContaining("base64");
    }

    @Test
    void acceptsLongSecretAndGeneratesRandomKeyWhenBlank() {
        assertThat(JwtConfig.signingKey(Base64.getEncoder().encodeToString(new byte[32])).getEncoded()).hasSize(32);
        assertThat(JwtConfig.signingKey("").getEncoded()).hasSize(32);
        assertThat(JwtConfig.signingKey(null).getEncoded()).isNotEqualTo(JwtConfig.signingKey(null).getEncoded());
    }

    @Test
    void productionModeRefusesBlankSecret() {
        AuthProperties prod = new AuthProperties("  ", "hanyu-ai", java.time.Duration.ofMinutes(15),
            java.time.Duration.ofDays(30), java.time.Duration.ofSeconds(30), 12, true,
            new AuthProperties.Cookie("hanyu_rt", true, "Strict", "/api/v1/auth"));
        assertThatThrownBy(() -> new JwtConfig().jwtSigningKey(prod)).hasMessageContaining("required");
    }
}
