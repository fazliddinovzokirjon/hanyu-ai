package uz.hanyu.system;

import static org.hamcrest.Matchers.notNullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MockMvc;
import uz.hanyu.support.IntegrationTest;

@IntegrationTest
class SystemApiIntegrationTest {

    @Autowired
    MockMvc mvc;

    @Test
    void healthReportsDatabaseUp() throws Exception {
        mvc.perform(get("/api/v1/system/health"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("UP"))
            .andExpect(jsonPath("$.database").value(true))
            .andExpect(jsonPath("$.version", notNullValue()))
            .andExpect(header().exists("X-Request-Id"));
    }

    @Test
    void echoesSafeIncomingRequestId() throws Exception {
        mvc.perform(get("/api/v1/system/health").header("X-Request-Id", "test-request-1234"))
            .andExpect(header().string("X-Request-Id", "test-request-1234"));
    }

    @Test
    void replacesUnsafeIncomingRequestId() throws Exception {
        mvc.perform(get("/api/v1/system/health").header("X-Request-Id", "<script>"))
            .andExpect(header().string("X-Request-Id", org.hamcrest.Matchers.not("<script>")));
    }

    @Test
    void protectedEndpointsReturn401ProblemJson() throws Exception {
        mvc.perform(get("/api/v1/me"))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.code").value("UNAUTHORIZED"))
            .andExpect(jsonPath("$.status").value(401));
        mvc.perform(post("/api/v1/stages"))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void corsPreflightAllowsConfiguredOriginOnly() throws Exception {
        mvc.perform(options("/api/v1/stages")
                .header("Origin", "http://localhost:5173")
                .header("Access-Control-Request-Method", "GET"))
            .andExpect(status().isOk())
            .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:5173"));

        mvc.perform(options("/api/v1/stages")
                .header("Origin", "https://evil.example")
                .header("Access-Control-Request-Method", "GET"))
            .andExpect(status().isForbidden());
    }

    @Test
    void headRequestsOnPublicEndpointsAreAllowed() throws Exception {
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.head("/api/v1/stages"))
            .andExpect(status().isOk());
    }

    @Test
    void actuatorHealthIsPublic() throws Exception {
        mvc.perform(get("/actuator/health"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("UP"));
    }
}
