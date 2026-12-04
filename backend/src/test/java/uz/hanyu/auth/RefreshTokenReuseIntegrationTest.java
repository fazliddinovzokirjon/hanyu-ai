package uz.hanyu.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import uz.hanyu.support.AuthTestClient;
import uz.hanyu.support.IntegrationTest;

/** With no grace window, presenting a rotated token is theft: the whole family is revoked. */
@IntegrationTest
@TestPropertySource(properties = "hanyu.auth.rotation-grace=0s")
class RefreshTokenReuseIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;

    @Test
    void reusingARotatedTokenRevokesTheWholeFamilyButNotOtherDevices() throws Exception {
        AuthTestClient client = new AuthTestClient(mvc, json);
        AuthTestClient.Session original = client.register();
        AuthTestClient.Session otherDevice = client.login(original.email(), AuthTestClient.PASSWORD);

        AuthTestClient.Session rotated = client.toSession(original.email(),
            mvc.perform(post("/api/v1/auth/refresh").cookie(original.cookie()))
                .andExpect(status().isOk()).andReturn().getResponse());

        // Attacker replays the stolen, already-rotated token.
        mvc.perform(post("/api/v1/auth/refresh").cookie(original.cookie()))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.code").value("INVALID_REFRESH_TOKEN"));
        // The legitimate successor is now dead too …
        mvc.perform(post("/api/v1/auth/refresh").cookie(rotated.cookie()))
            .andExpect(status().isUnauthorized());
        // … but a separate login (different family) is untouched.
        mvc.perform(post("/api/v1/auth/refresh").cookie(otherDevice.cookie()))
            .andExpect(status().isOk());

        List<String> reasons = jdbc.queryForList("""
            select revoked_reason from refresh_tokens t join users u on u.id = t.user_id
            where u.email = ? and revoked_reason = 'REUSE_DETECTED'""", String.class, original.email());
        assertThat(reasons).isNotEmpty();
    }
}
