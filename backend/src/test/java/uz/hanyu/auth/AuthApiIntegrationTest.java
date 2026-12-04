package uz.hanyu.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.cookie;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.test.web.servlet.MockMvc;
import uz.hanyu.support.AuthTestClient;
import uz.hanyu.support.IntegrationTest;

@IntegrationTest
class AuthApiIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    @Autowired JwtEncoder jwtEncoder;

    AuthTestClient client;

    @BeforeEach
    void setUp() {
        client = new AuthTestClient(mvc, json);
    }

    private String body(Object o) throws Exception {
        return json.writeValueAsString(o);
    }

    // --- registration ------------------------------------------------------------------

    @Test
    void registerCreatesUserWithDefaultsAndReturnsSession() throws Exception {
        String email = AuthTestClient.uniqueEmail();
        mvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON)
                .header("User-Agent", "JUnit")
                .content(body(Map.of("email", "  " + email.toUpperCase() + " ", "password", AuthTestClient.PASSWORD,
                    "displayName", " Dilnoza ", "learningGoal", "WORK"))))
            .andExpect(status().isCreated())
            .andExpect(header().string("Cache-Control", "no-store"))
            .andExpect(jsonPath("$.tokenType").value("Bearer"))
            .andExpect(jsonPath("$.expiresIn").value(900))
            .andExpect(jsonPath("$.refreshToken").doesNotExist())
            .andExpect(jsonPath("$.user.email").value(email))
            .andExpect(jsonPath("$.user.profile.displayName").value("Dilnoza"))
            .andExpect(jsonPath("$.user.profile.timezone").value("Asia/Tashkent"))
            .andExpect(jsonPath("$.user.profile.interfaceLanguage").value("uz"))
            .andExpect(jsonPath("$.user.profile.learningGoal").value("WORK"))
            .andExpect(jsonPath("$.user.profile.currentLevel.code").value("A0"))
            .andExpect(jsonPath("$.user.settings.theme").value("SYSTEM"))
            .andExpect(jsonPath("$.user.settings.remindersEnabled").value(false))
            .andExpect(jsonPath("$.user.settings.reminderTime").value("19:00"))
            .andExpect(jsonPath("$.user.dailyGoal.totalMinutes").value(50))
            .andExpect(cookie().httpOnly(AuthTestClient.COOKIE, true))
            .andExpect(cookie().secure(AuthTestClient.COOKIE, true))
            .andExpect(cookie().path(AuthTestClient.COOKIE, "/api/v1/auth"))
            .andExpect(cookie().sameSite(AuthTestClient.COOKIE, "Strict"))
            .andExpect(cookie().maxAge(AuthTestClient.COOKIE, 30 * 24 * 3600));

        String hash = jdbc.queryForObject("select password_hash from users where email = ?", String.class, email);
        assertThat(hash).startsWith("$2a$").doesNotContain(AuthTestClient.PASSWORD);
        Integer tokens = jdbc.queryForObject(
            "select count(*) from refresh_tokens t join users u on u.id = t.user_id where u.email = ?", Integer.class, email);
        assertThat(tokens).isEqualTo(1);
        String ua = jdbc.queryForObject(
            "select user_agent from refresh_tokens t join users u on u.id = t.user_id where u.email = ?", String.class, email);
        assertThat(ua).isEqualTo("JUnit");
    }

    @Test
    void storedRefreshTokenIsHashedNotRaw() throws Exception {
        AuthTestClient.Session s = client.register();
        List<String> hashes = jdbc.queryForList(
            "select token_hash from refresh_tokens t join users u on u.id = t.user_id where u.email = ?", String.class, s.email());
        assertThat(hashes).hasSize(1);
        assertThat(hashes.get(0)).hasSize(64).isNotEqualTo(s.refreshToken()).isEqualTo(RefreshTokenService.hash(s.refreshToken()));
    }

    @Test
    void duplicateEmailIsRejectedCaseInsensitively() throws Exception {
        String email = AuthTestClient.uniqueEmail();
        client.register(email);
        mvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON)
                .content(body(Map.of("email", email.toUpperCase(), "password", AuthTestClient.PASSWORD, "displayName", "B"))))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("EMAIL_TAKEN"));
    }

    @Test
    void registrationValidatesInput() throws Exception {
        mvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON)
                .content(body(Map.of("email", "not-an-email", "password", "short", "displayName", "",
                    "timezone", "Mars/Olympus"))))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
            .andExpect(jsonPath("$.errors[*].field", hasItem("email")))
            .andExpect(jsonPath("$.errors[*].field", hasItem("password")))
            .andExpect(jsonPath("$.errors[*].field", hasItem("displayName")))
            .andExpect(jsonPath("$.errors[*].field", hasItem("timezone")));
    }

    @Test
    void malformedJsonIsBadRequest() throws Exception {
        mvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON).content("{nope"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.code").value("BAD_REQUEST"));
    }

    // --- login ----------------------------------------------------------------------------

    @Test
    void loginWithCorrectPasswordIssuesNewSession() throws Exception {
        AuthTestClient.Session reg = client.register();
        AuthTestClient.Session login = client.login(reg.email().toUpperCase(), AuthTestClient.PASSWORD);
        assertThat(login.accessToken()).isNotBlank();
        assertThat(login.refreshToken()).isNotBlank().isNotEqualTo(reg.refreshToken());
        mvc.perform(get("/api/v1/me").header("Authorization", login.bearer()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.email").value(reg.email()));
        assertThat(jdbc.queryForObject("select last_login_at from users where email = ?", Instant.class, reg.email()))
            .isNotNull();
    }

    @Test
    void wrongPasswordAndUnknownEmailGiveTheSameError() throws Exception {
        AuthTestClient.Session reg = client.register();
        mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content(body(Map.of("email", reg.email(), "password", "WrongPass123"))))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.code").value("INVALID_CREDENTIALS"))
            .andExpect(cookie().doesNotExist(AuthTestClient.COOKIE));
        mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content(body(Map.of("email", AuthTestClient.uniqueEmail(), "password", "WrongPass123"))))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.code").value("INVALID_CREDENTIALS"));
    }

    @Test
    void disabledAccountCannotLogInButOnlyAfterCorrectPassword() throws Exception {
        AuthTestClient.Session reg = client.register();
        jdbc.update("update users set enabled = false where email = ?", reg.email());
        mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content(body(Map.of("email", reg.email(), "password", "WrongPass123"))))
            .andExpect(jsonPath("$.code").value("INVALID_CREDENTIALS"));
        mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content(body(Map.of("email", reg.email(), "password", AuthTestClient.PASSWORD))))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.code").value("ACCOUNT_DISABLED"));
        // Existing refresh tokens stop working too.
        mvc.perform(post("/api/v1/auth/refresh").cookie(reg.cookie()))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.code").value("INVALID_REFRESH_TOKEN"));
    }

    // --- access tokens --------------------------------------------------------------------

    @Test
    void protectedEndpointRejectsMissingMalformedTamperedAndExpiredTokens() throws Exception {
        AuthTestClient.Session s = client.register();
        mvc.perform(get("/api/v1/me")).andExpect(status().isUnauthorized())
            .andExpect(header().string("WWW-Authenticate", containsString("Bearer")))
            .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
        mvc.perform(get("/api/v1/me").header("Authorization", "Bearer not.a.jwt"))
            .andExpect(status().isUnauthorized()).andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

        String[] parts = s.accessToken().split("\\.");
        String tampered = parts[0] + "." + parts[1] + "." + new StringBuilder(parts[2]).reverse();
        mvc.perform(get("/api/v1/me").header("Authorization", "Bearer " + tampered))
            .andExpect(status().isUnauthorized());

        String userId = s.body().at("/user/id").asText();
        Instant past = Instant.now().minusSeconds(3600);
        mvc.perform(get("/api/v1/me").header("Authorization", "Bearer " + mint(userId, past, past.plusSeconds(60), "access")))
            .andExpect(status().isUnauthorized());
        // Right signature but wrong token type / issuer are rejected as well.
        Instant now = Instant.now();
        mvc.perform(get("/api/v1/me").header("Authorization", "Bearer " + mint(userId, now, now.plusSeconds(60), "refresh")))
            .andExpect(status().isUnauthorized());
        // Control: a correctly minted token works.
        mvc.perform(get("/api/v1/me").header("Authorization", "Bearer " + mint(userId, now, now.plusSeconds(60), "access")))
            .andExpect(status().isOk());
    }

    @Test
    void tokenForDeletedUserIsUnauthorized() throws Exception {
        AuthTestClient.Session s = client.register();
        jdbc.update("delete from users where email = ?", s.email());
        mvc.perform(get("/api/v1/me").header("Authorization", s.bearer()))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
    }

    private String mint(String subject, Instant iat, Instant exp, String type) {
        JwtClaimsSet claims = JwtClaimsSet.builder().issuer("hanyu-ai").subject(subject).issuedAt(iat).expiresAt(exp)
            .claim("typ", type).claim("roles", List.of("USER")).build();
        return jwtEncoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims)).getTokenValue();
    }

    // --- refresh & logout -----------------------------------------------------------------

    @Test
    void refreshRotatesTheCookieAndIssuesNewAccessToken() throws Exception {
        AuthTestClient.Session s = client.register();
        MockHttpServletResponse res = mvc.perform(post("/api/v1/auth/refresh").cookie(s.cookie()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.accessToken").isNotEmpty())
            .andExpect(jsonPath("$.user.email").value(s.email()))
            .andReturn().getResponse();
        AuthTestClient.Session next = client.toSession(s.email(), res);
        assertThat(next.refreshToken()).isNotEqualTo(s.refreshToken());

        // Old token presented again immediately (e.g. a second tab) → conflict, not a revocation.
        mvc.perform(post("/api/v1/auth/refresh").cookie(s.cookie()))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("REFRESH_CONFLICT"));
        // The new token still works.
        mvc.perform(post("/api/v1/auth/refresh").cookie(next.cookie())).andExpect(status().isOk());
    }

    @Test
    void refreshWithoutOrWithUnknownCookieIsRejectedAndCookieCleared() throws Exception {
        mvc.perform(post("/api/v1/auth/refresh"))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.code").value("INVALID_REFRESH_TOKEN"));
        mvc.perform(post("/api/v1/auth/refresh").cookie(new Cookie(AuthTestClient.COOKIE, "forged-token")))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.code").value("INVALID_REFRESH_TOKEN"))
            .andExpect(cookie().maxAge(AuthTestClient.COOKIE, 0));
    }

    @Test
    void expiredRefreshTokenIsRejected() throws Exception {
        AuthTestClient.Session s = client.register();
        jdbc.update("update refresh_tokens set expires_at = now() - interval '1 minute' where token_hash = ?",
            RefreshTokenService.hash(s.refreshToken()));
        mvc.perform(post("/api/v1/auth/refresh").cookie(s.cookie()))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.code").value("INVALID_REFRESH_TOKEN"));
    }

    @Test
    void logoutRevokesThisDeviceOnlyAndIsIdempotent() throws Exception {
        AuthTestClient.Session phone = client.register();
        AuthTestClient.Session laptop = client.login(phone.email(), AuthTestClient.PASSWORD);

        mvc.perform(post("/api/v1/auth/logout").cookie(phone.cookie()))
            .andExpect(status().isNoContent())
            .andExpect(cookie().maxAge(AuthTestClient.COOKIE, 0));
        mvc.perform(post("/api/v1/auth/logout").cookie(phone.cookie())).andExpect(status().isNoContent());
        mvc.perform(post("/api/v1/auth/logout")).andExpect(status().isNoContent());

        mvc.perform(post("/api/v1/auth/refresh").cookie(phone.cookie()))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.code").value("INVALID_REFRESH_TOKEN"));
        mvc.perform(post("/api/v1/auth/refresh").cookie(laptop.cookie())).andExpect(status().isOk());
    }

    @Test
    void logoutAllRevokesEverySession() throws Exception {
        AuthTestClient.Session a = client.register();
        AuthTestClient.Session b = client.login(a.email(), AuthTestClient.PASSWORD);
        mvc.perform(post("/api/v1/auth/logout-all")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/auth/logout-all").header("Authorization", a.bearer()))
            .andExpect(status().isNoContent());
        mvc.perform(post("/api/v1/auth/refresh").cookie(a.cookie())).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/auth/refresh").cookie(b.cookie())).andExpect(status().isUnauthorized());
    }

    // --- password change ------------------------------------------------------------------

    @Test
    void changePasswordRequiresCurrentPasswordAndRevokesOtherSessions() throws Exception {
        AuthTestClient.Session a = client.register();
        AuthTestClient.Session other = client.login(a.email(), AuthTestClient.PASSWORD);

        mvc.perform(put("/api/v1/me/password").header("Authorization", a.bearer()).contentType(MediaType.APPLICATION_JSON)
                .content(body(Map.of("currentPassword", "WrongPass123", "newPassword", "YangiParol2025"))))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.code").value("WRONG_CURRENT_PASSWORD"));
        mvc.perform(put("/api/v1/me/password").header("Authorization", a.bearer()).contentType(MediaType.APPLICATION_JSON)
                .content(body(Map.of("currentPassword", AuthTestClient.PASSWORD, "newPassword", "weak"))))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));

        MockHttpServletResponse res = mvc.perform(put("/api/v1/me/password").header("Authorization", a.bearer())
                .contentType(MediaType.APPLICATION_JSON)
                .content(body(Map.of("currentPassword", AuthTestClient.PASSWORD, "newPassword", "YangiParol2025"))))
            .andExpect(status().isOk())
            .andExpect(cookie().exists(AuthTestClient.COOKIE))
            .andReturn().getResponse();
        AuthTestClient.Session fresh = client.toSession(a.email(), res);

        mvc.perform(post("/api/v1/auth/refresh").cookie(other.cookie())).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/auth/refresh").cookie(a.cookie())).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/auth/refresh").cookie(fresh.cookie())).andExpect(status().isOk());

        mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content(body(Map.of("email", a.email(), "password", AuthTestClient.PASSWORD))))
            .andExpect(status().isUnauthorized());
        client.login(a.email(), "YangiParol2025");
    }

    @Test
    void responsesNeverLeakPasswordHash() throws Exception {
        AuthTestClient.Session s = client.register();
        mvc.perform(get("/api/v1/me").header("Authorization", s.bearer()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.passwordHash").doesNotExist())
            .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.content()
                .string(not(containsString("$2a$"))));
    }

    @Test
    void corsAllowsCredentialsForConfiguredOriginOnly() throws Exception {
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options("/api/v1/auth/refresh")
                .header("Origin", "http://localhost:5173")
                .header("Access-Control-Request-Method", "POST"))
            .andExpect(status().isOk())
            .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:5173"))
            .andExpect(header().string("Access-Control-Allow-Credentials", "true"));
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options("/api/v1/auth/refresh")
                .header("Origin", "https://evil.example")
                .header("Access-Control-Request-Method", "POST"))
            .andExpect(status().isForbidden());
        assertThat(UUID.randomUUID()).isNotNull();
    }
}
