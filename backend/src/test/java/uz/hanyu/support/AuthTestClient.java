package uz.hanyu.support;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;

/** Small helper for driving the auth API in integration tests. */
public final class AuthTestClient {

    public static final String PASSWORD = "Parol2024xitoy";
    public static final String COOKIE = "hanyu_rt";

    public record Session(String email, String accessToken, String refreshToken, JsonNode body) {
        public String bearer() {
            return "Bearer " + accessToken;
        }

        public Cookie cookie() {
            return new Cookie(COOKIE, refreshToken);
        }
    }

    private final MockMvc mvc;
    private final ObjectMapper json;

    public AuthTestClient(MockMvc mvc, ObjectMapper json) {
        this.mvc = mvc;
        this.json = json;
    }

    public static String uniqueEmail() {
        return "user-" + UUID.randomUUID() + "@example.uz";
    }

    public Session register() throws Exception {
        return register(uniqueEmail());
    }

    public Session register(String email) throws Exception {
        MockHttpServletResponse res = mvc.perform(post("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of(
                    "email", email, "password", PASSWORD, "displayName", "Ali", "timezone", "Asia/Shanghai"))))
            .andReturn().getResponse();
        if (res.getStatus() != 201) {
            throw new AssertionError("register failed: " + res.getStatus() + " " + res.getContentAsString());
        }
        return toSession(email, res);
    }

    public Session login(String email, String password) throws Exception {
        MockHttpServletResponse res = mvc.perform(post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("email", email, "password", password))))
            .andReturn().getResponse();
        if (res.getStatus() != 200) {
            throw new AssertionError("login failed: " + res.getStatus() + " " + res.getContentAsString());
        }
        return toSession(email, res);
    }

    public Session toSession(String email, MockHttpServletResponse res) throws Exception {
        JsonNode body = json.readTree(res.getContentAsString());
        Cookie cookie = res.getCookie(COOKIE);
        return new Session(email, body.get("accessToken").asText(), cookie == null ? null : cookie.getValue(), body);
    }
}
