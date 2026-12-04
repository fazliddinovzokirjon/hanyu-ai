package uz.hanyu.user;

import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.hasItem;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import uz.hanyu.support.AuthTestClient;
import uz.hanyu.support.IntegrationTest;

@IntegrationTest
class MeApiIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;

    AuthTestClient.Session session;

    @BeforeEach
    void setUp() throws Exception {
        session = new AuthTestClient(mvc, json).register();
    }

    private ResultActions putJson(String path, Object body) throws Exception {
        return mvc.perform(put(path).header("Authorization", session.bearer())
            .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body)));
    }

    // --- profile ---------------------------------------------------------------------------

    @Test
    void updatesProfileIncludingTimezone() throws Exception {
        putJson("/api/v1/me/profile", Map.of("displayName", "  Jasur  ", "interfaceLanguage", "uz",
                "timezone", "Asia/Shanghai", "learningGoal", "CONVERSATION"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.profile.displayName").value("Jasur"))
            .andExpect(jsonPath("$.profile.timezone").value("Asia/Shanghai"))
            .andExpect(jsonPath("$.profile.learningGoal").value("CONVERSATION"));
        mvc.perform(get("/api/v1/me").header("Authorization", session.bearer()))
            .andExpect(jsonPath("$.profile.displayName").value("Jasur"));
    }

    @Test
    void rejectsInvalidProfile() throws Exception {
        putJson("/api/v1/me/profile", Map.of("displayName", "x".repeat(61), "interfaceLanguage", "fr",
                "timezone", "UTC+5", "learningGoal", "WORK"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.errors[*].field", containsInAnyOrder("displayName", "interfaceLanguage", "timezone")));
        putJson("/api/v1/me/profile", Map.of("displayName", "A", "interfaceLanguage", "uz",
                "timezone", "Asia/Tashkent", "learningGoal", "BECOME_EMPEROR"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.code").value("BAD_REQUEST"));
    }

    // --- settings & reminders ----------------------------------------------------------------

    private Map<String, Object> settings() {
        Map<String, Object> m = new HashMap<>();
        m.put("theme", "DARK");
        m.put("audioSpeed", 0.75);
        m.put("showPinyin", false);
        m.put("remindersEnabled", true);
        m.put("reminderTime", "07:30");
        m.put("reminderDays", List.of("MONDAY", "WEDNESDAY", "FRIDAY"));
        return m;
    }

    @Test
    void updatesSettingsAndReminderPreferences() throws Exception {
        putJson("/api/v1/me/settings", settings())
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.settings.theme").value("DARK"))
            .andExpect(jsonPath("$.settings.audioSpeed").value(0.75))
            .andExpect(jsonPath("$.settings.showPinyin").value(false))
            .andExpect(jsonPath("$.settings.remindersEnabled").value(true))
            .andExpect(jsonPath("$.settings.reminderTime").value("07:30"))
            .andExpect(jsonPath("$.settings.reminderDays", containsInAnyOrder("MONDAY", "WEDNESDAY", "FRIDAY")));
    }

    @Test
    void remindersNeedAtLeastOneDayAndValidValues() throws Exception {
        Map<String, Object> m = settings();
        m.put("reminderDays", List.of());
        putJson("/api/v1/me/settings", m)
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.errors[*].field", hasItem("reminderDaysConsistent")));

        m = settings();
        m.put("remindersEnabled", false);
        m.put("reminderDays", List.of());
        putJson("/api/v1/me/settings", m).andExpect(status().isOk());

        m = settings();
        m.put("audioSpeed", 3);
        putJson("/api/v1/me/settings", m)
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.errors[*].field", hasItem("audioSpeed")));

        m = settings();
        m.put("reminderTime", "25:99");
        putJson("/api/v1/me/settings", m).andExpect(status().isBadRequest());
    }

    // --- daily goal ---------------------------------------------------------------------------

    @Test
    void updatesDailyGoal() throws Exception {
        putJson("/api/v1/me/daily-goal", Map.of("vocabularyMinutes", 15, "pronunciationMinutes", 5,
                "listeningMinutes", 10, "speakingMinutes", 0, "conversationMinutes", 20, "newWordsPerDay", 7))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.dailyGoal.vocabularyMinutes").value(15))
            .andExpect(jsonPath("$.dailyGoal.speakingMinutes").value(0))
            .andExpect(jsonPath("$.dailyGoal.newWordsPerDay").value(7))
            .andExpect(jsonPath("$.dailyGoal.totalMinutes").value(50));
    }

    @Test
    void dailyGoalTotalAndRangesAreValidated() throws Exception {
        putJson("/api/v1/me/daily-goal", Map.of("vocabularyMinutes", 0, "pronunciationMinutes", 0,
                "listeningMinutes", 0, "speakingMinutes", 0, "conversationMinutes", 0, "newWordsPerDay", 5))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.errors[*].field", hasItem("totalInRange")));
        putJson("/api/v1/me/daily-goal", Map.of("vocabularyMinutes", 500, "pronunciationMinutes", -1,
                "listeningMinutes", 10, "speakingMinutes", 10, "conversationMinutes", 10, "newWordsPerDay", 99))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.errors[*].field",
                org.hamcrest.Matchers.hasItems("vocabularyMinutes", "pronunciationMinutes", "newWordsPerDay")));
        putJson("/api/v1/me/daily-goal", Map.of("vocabularyMinutes", 10))
            .andExpect(status().isBadRequest());
    }

    // --- isolation -----------------------------------------------------------------------------

    @Test
    void usersOnlyEverSeeTheirOwnData() throws Exception {
        AuthTestClient.Session other = new AuthTestClient(mvc, json).register();
        putJson("/api/v1/me/profile", Map.of("displayName", "Birinchi", "interfaceLanguage", "uz",
            "timezone", "Asia/Tashkent", "learningGoal", "WORK")).andExpect(status().isOk());
        mvc.perform(get("/api/v1/me").header("Authorization", other.bearer()))
            .andExpect(jsonPath("$.email").value(other.email()))
            .andExpect(jsonPath("$.profile.displayName").value("Ali"));
    }

    @Test
    void meEndpointsRequireAuthentication() throws Exception {
        mvc.perform(put("/api/v1/me/settings").contentType(MediaType.APPLICATION_JSON).content("{}"))
            .andExpect(status().isUnauthorized());
        mvc.perform(put("/api/v1/me/daily-goal").contentType(MediaType.APPLICATION_JSON).content("{}"))
            .andExpect(status().isUnauthorized());
    }
}
