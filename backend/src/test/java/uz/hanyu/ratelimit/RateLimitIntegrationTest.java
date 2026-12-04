package uz.hanyu.ratelimit;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import uz.hanyu.support.AuthTestClient;
import uz.hanyu.support.IntegrationTest;

@IntegrationTest
@TestPropertySource(properties = {
    "hanyu.rate-limit.login-per-ip.capacity=5",
    "hanyu.rate-limit.login-per-email.capacity=3",
    "hanyu.rate-limit.api-per-ip.capacity=4",
    "hanyu.rate-limit.api-per-user.capacity=6",
})
class RateLimitIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired RateLimiter limiter;

    @BeforeEach
    void reset() {
        limiter.reset();
    }

    private String login(String email) throws Exception {
        return json.writeValueAsString(Map.of("email", email, "password", "WrongPass123"));
    }

    @Test
    void loginAttemptsPerAccountAreLimitedAcrossIps() throws Exception {
        String email = AuthTestClient.uniqueEmail();
        for (int i = 0; i < 3; i++) {
            String ip = "10.0.0." + i;
            mvc.perform(post("/api/v1/auth/login").with(r -> { r.setRemoteAddr(ip); return r; })
                    .contentType(MediaType.APPLICATION_JSON).content(login(email)))
                .andExpect(status().isUnauthorized());
        }
        mvc.perform(post("/api/v1/auth/login").with(r -> { r.setRemoteAddr("10.0.0.99"); return r; })
                .contentType(MediaType.APPLICATION_JSON).content(login(email)))
            .andExpect(status().isTooManyRequests())
            .andExpect(header().exists("Retry-After"))
            .andExpect(jsonPath("$.code").value("RATE_LIMITED"));
    }

    @Test
    void loginAttemptsPerIpAreLimitedAcrossAccounts() throws Exception {
        for (int i = 0; i < 5; i++) {
            mvc.perform(post("/api/v1/auth/login").with(r -> { r.setRemoteAddr("10.1.1.1"); return r; })
                    .contentType(MediaType.APPLICATION_JSON).content(login(AuthTestClient.uniqueEmail())))
                .andExpect(status().isUnauthorized());
        }
        mvc.perform(post("/api/v1/auth/login").with(r -> { r.setRemoteAddr("10.1.1.1"); return r; })
                .contentType(MediaType.APPLICATION_JSON).content(login(AuthTestClient.uniqueEmail())))
            .andExpect(status().isTooManyRequests())
            .andExpect(jsonPath("$.code").value("RATE_LIMITED"));
        // A different client is unaffected.
        mvc.perform(post("/api/v1/auth/login").with(r -> { r.setRemoteAddr("10.1.1.2"); return r; })
                .contentType(MediaType.APPLICATION_JSON).content(login(AuthTestClient.uniqueEmail())))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void anonymousApiTrafficIsLimitedPerIp() throws Exception {
        for (int i = 0; i < 4; i++) {
            mvc.perform(get("/api/v1/stages").with(r -> { r.setRemoteAddr("10.2.2.2"); return r; }))
                .andExpect(status().isOk());
        }
        mvc.perform(get("/api/v1/stages").with(r -> { r.setRemoteAddr("10.2.2.2"); return r; }))
            .andExpect(status().isTooManyRequests());
    }

    @Test
    void authenticatedApiTrafficIsLimitedPerUserNotPerIp() throws Exception {
        AuthTestClient.Session s = new AuthTestClient(mvc, json).register();
        for (int i = 0; i < 6; i++) {
            String ip = "10.3.3." + i;
            mvc.perform(get("/api/v1/me").header("Authorization", s.bearer()).with(r -> { r.setRemoteAddr(ip); return r; }))
                .andExpect(status().isOk());
        }
        mvc.perform(get("/api/v1/me").header("Authorization", s.bearer()))
            .andExpect(status().isTooManyRequests())
            .andExpect(header().exists("Retry-After"));
    }

    @Test
    void actuatorHealthIsNotRateLimited() throws Exception {
        for (int i = 0; i < 10; i++) {
            mvc.perform(get("/actuator/health").with(r -> { r.setRemoteAddr("10.4.4.4"); return r; }))
                .andExpect(status().isOk());
        }
    }
}
