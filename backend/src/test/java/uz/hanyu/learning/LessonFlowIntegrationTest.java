package uz.hanyu.learning;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import uz.hanyu.learning.LessonPlayer.Exercise;
import uz.hanyu.support.AuthTestClient;
import uz.hanyu.support.AuthTestClient.Session;
import uz.hanyu.support.IntegrationTest;

/**
 * The Phase 3 completion criteria through the real API and PostgreSQL: open the course, start the
 * first lesson, answer exercises, receive a real score, save progress and continue.
 */
@IntegrationTest
class LessonFlowIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcClient jdbc;

    LessonPlayer player;
    Session user;

    @BeforeEach
    void setUp() throws Exception {
        player = new LessonPlayer(mvc, json, jdbc);
        user = new AuthTestClient(mvc, json).register();
    }

    private JsonNode body(MockHttpServletResponse r) throws Exception {
        return json.readTree(r.getContentAsString(java.nio.charset.StandardCharsets.UTF_8));
    }

    @Test
    void attemptsRequireAuthentication() throws Exception {
        mvc.perform(post("/api/v1/lessons/pinyin-intro/attempts")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/progress/summary")).andExpect(status().isUnauthorized());
    }

    @Test
    void fullFirstLessonFlowWithRealScoreAndProgress() throws Exception {
        // Locked: lesson 2 requires lesson 1.
        MockHttpServletResponse locked = player.start(user.bearer(), "tones");
        assertThat(locked.getStatus()).isEqualTo(409);
        assertThat(body(locked).get("code").asText()).isEqualTo("LESSON_LOCKED");

        // Start lesson 1, then "continue" returns the same open attempt.
        MockHttpServletResponse started = player.start(user.bearer(), "pinyin-intro");
        assertThat(started.getStatus()).isEqualTo(201);
        String attempt = body(started).get("attemptId").asText();
        MockHttpServletResponse again = player.start(user.bearer(), "pinyin-intro");
        assertThat(again.getStatus()).isEqualTo(200);
        assertThat(body(again).get("attemptId").asText()).isEqualTo(attempt);
        assertThat(body(again).get("resumed").asBoolean()).isTrue();

        // Practice: wrong, then right — both stored.
        Exercise practice = player.exercises("pinyin-intro", "PRACTICE").get(2);
        JsonNode wrong = body(player.answer(user.bearer(), attempt, practice.id(), player.wrongAnswer(practice)));
        assertThat(wrong.get("correct").asBoolean()).isFalse();
        assertThat(wrong.get("solution").get("optionId").asText()).isEqualTo(practice.solution().get("optionId").asText());
        assertThat(wrong.get("explanationUz").asText()).contains("mǎ");
        JsonNode right = body(player.answer(user.bearer(), attempt, practice.id(), player.correctAnswer(practice)));
        assertThat(right.get("correct").asBoolean()).isTrue();

        // Save position; resuming reports it and the answer history.
        mvc.perform(put("/api/v1/lesson-attempts/" + attempt + "/position").header("Authorization", user.bearer())
                .contentType(MediaType.APPLICATION_JSON).content("{\"step\":4,\"activeSeconds\":2}"))
            .andExpect(status().isNoContent());
        JsonNode resumed = body(player.start(user.bearer(), "pinyin-intro"));
        assertThat(resumed.get("lastStep").asInt()).isEqualTo(4);
        assertThat(resumed.get("answers").get(0).get("attempts").asInt()).isEqualTo(2);
        assertThat(resumed.get("answers").get(0).get("firstCorrect").asBoolean()).isFalse();

        // Completing before the assessment is answered is refused.
        MockHttpServletResponse early = player.complete(user.bearer(), attempt, 30);
        assertThat(early.getStatus()).isEqualTo(409);
        assertThat(body(early).get("code").asText()).isEqualTo("ASSESSMENT_INCOMPLETE");

        // Assessment: 5 of 6 right. A second answer to the same question is refused.
        List<Exercise> assessment = player.exercises("pinyin-intro", "ASSESSMENT");
        for (Exercise e : assessment) {
            JsonNode a = e.position() == 3 ? player.wrongAnswer(e) : player.correctAnswer(e);
            assertThat(player.answer(user.bearer(), attempt, e.id(), a).getStatus()).isEqualTo(200);
        }
        MockHttpServletResponse dup = player.answer(user.bearer(), attempt, assessment.get(2).id(),
            player.correctAnswer(assessment.get(2)));
        assertThat(dup.getStatus()).isEqualTo(409);
        assertThat(body(dup).get("code").asText()).isEqualTo("ALREADY_ANSWERED");

        JsonNode result = body(player.complete(user.bearer(), attempt, 999));
        assertThat(result.get("score").asInt()).isEqualTo(5);
        assertThat(result.get("maxScore").asInt()).isEqualTo(6);
        assertThat(result.get("percent").asInt()).isEqualTo(83);
        assertThat(result.get("passed").asBoolean()).isTrue();
        assertThat(result.get("firstCompletion").asBoolean()).isTrue();
        assertThat(result.get("weakTopics").toString()).contains("PINYIN");
        assertThat(result.get("nextLesson").get("code").asText()).isEqualTo("tones");
        assertThat(result.get("activeSeconds").asInt()).as("clamped to wall-clock time").isLessThan(120);

        // Closed attempt cannot be changed; the result can be read again.
        assertThat(player.complete(user.bearer(), attempt, 10).getStatus()).isEqualTo(409);
        mvc.perform(get("/api/v1/lesson-attempts/" + attempt + "/result").header("Authorization", user.bearer()))
            .andExpect(status().isOk()).andExpect(jsonPath("$.percent").value(83));

        // Progress: lesson 1 completed, lesson 2 unlocked and recommended, lesson 3 still locked.
        mvc.perform(get("/api/v1/progress/courses/zh-practical").header("Authorization", user.bearer()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.completedLessons").value(1))
            .andExpect(jsonPath("$.totalLessons").value(12))
            .andExpect(jsonPath("$.currentStage.code").value("absolute-beginner"))
            .andExpect(jsonPath("$.nextLesson.code").value("tones"))
            .andExpect(jsonPath("$.lessons[0].status").value("COMPLETED"))
            .andExpect(jsonPath("$.lessons[0].bestPercent").value(83))
            .andExpect(jsonPath("$.lessons[1].status").value("AVAILABLE"))
            .andExpect(jsonPath("$.lessons[2].status").value("LOCKED"))
            .andExpect(jsonPath("$.lessons[2].missingPrerequisites[0]").value("tones"));

        // Now lesson 2 can be started.
        assertThat(player.start(user.bearer(), "tones").getStatus()).isEqualTo(201);
    }

    @Test
    void failingTheAssessmentDoesNotUnlockTheNextLessonButCountsAsAnAttempt() throws Exception {
        JsonNode result = player.pass(user.bearer(), "pinyin-intro", Set.of(1, 2, 3, 4));
        assertThat(result.get("percent").asInt()).isEqualTo(33);
        assertThat(result.get("passed").asBoolean()).isFalse();
        assertThat(result.get("nextLesson").get("code").asText()).as("retry the same lesson").isEqualTo("pinyin-intro");
        assertThat(player.start(user.bearer(), "tones").getStatus()).isEqualTo(409);

        // Retake: a new attempt is created and passing unlocks lesson 2; best score is kept.
        JsonNode retake = player.pass(user.bearer(), "pinyin-intro", Set.of());
        assertThat(retake.get("percent").asInt()).isEqualTo(100);
        mvc.perform(get("/api/v1/progress/courses/zh-practical").header("Authorization", user.bearer()))
            .andExpect(jsonPath("$.lessons[0].bestPercent").value(100))
            .andExpect(jsonPath("$.lessons[0].lastPercent").value(100))
            .andExpect(jsonPath("$.lessons[0].attempts").value(2));
    }

    @Test
    void listeningCanBeSkippedWithoutAffectingTheScoreOtherTypesCannot() throws Exception {
        String attempt = body(player.start(user.bearer(), "pinyin-intro")).get("attemptId").asText();
        List<Exercise> assessment = player.exercises("pinyin-intro", "ASSESSMENT");
        for (Exercise e : assessment) {
            JsonNode a = "LISTENING".equals(e.type()) ? json.readTree("{\"skipped\":true}") : player.correctAnswer(e);
            assertThat(player.answer(user.bearer(), attempt, e.id(), a).getStatus()).isEqualTo(200);
        }
        JsonNode result = body(player.complete(user.bearer(), attempt, 10));
        assertThat(result.get("maxScore").asInt()).isEqualTo(5);
        assertThat(result.get("percent").asInt()).isEqualTo(100);

        String attempt2 = body(player.start(user.bearer(), "pinyin-intro")).get("attemptId").asText();
        Exercise mc = assessment.stream().filter(e -> "MULTIPLE_CHOICE".equals(e.type())).findFirst().orElseThrow();
        MockHttpServletResponse r = player.answer(user.bearer(), attempt2, mc.id(), json.readTree("{\"skipped\":true}"));
        assertThat(r.getStatus()).isEqualTo(400);
        assertThat(body(r).get("code").asText()).isEqualTo("INVALID_ANSWER");
    }

    @Test
    void malformedAnswersAndForeignExercisesAreRejected() throws Exception {
        String attempt = body(player.start(user.bearer(), "pinyin-intro")).get("attemptId").asText();
        Exercise e = player.exercises("pinyin-intro", "PRACTICE").get(0);
        assertThat(player.answer(user.bearer(), attempt, e.id(), json.readTree("{\"optionId\":\"zz\"}")).getStatus())
            .isEqualTo(400);
        Exercise foreign = player.exercises("tones", "PRACTICE").get(0);
        assertThat(body(player.answer(user.bearer(), attempt, foreign.id(), player.correctAnswer(foreign)))
            .get("code").asText()).isEqualTo("INVALID_ANSWER");
        mvc.perform(post("/api/v1/lesson-attempts/" + attempt + "/answers").header("Authorization", user.bearer())
                .contentType(MediaType.APPLICATION_JSON).content("{\"answer\":{}}"))
            .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        mvc.perform(put("/api/v1/lesson-attempts/" + attempt + "/position").header("Authorization", user.bearer())
                .contentType(MediaType.APPLICATION_JSON).content("{\"step\":400}"))
            .andExpect(status().isBadRequest());
        assertThat(jdbc.sql("SELECT count(*) FROM exercise_attempts WHERE lesson_attempt_id = :a")
            .param("a", UUID.fromString(attempt)).query(Integer.class).single()).as("nothing stored").isZero();
    }

    @Test
    void usersCannotSeeOrTouchEachOthersAttempts() throws Exception {
        String attempt = body(player.start(user.bearer(), "pinyin-intro")).get("attemptId").asText();
        Session other = new AuthTestClient(mvc, json).register();
        Exercise e = player.exercises("pinyin-intro", "PRACTICE").get(0);
        assertThat(player.answer(other.bearer(), attempt, e.id(), player.correctAnswer(e)).getStatus()).isEqualTo(404);
        assertThat(player.complete(other.bearer(), attempt, 1).getStatus()).isEqualTo(404);
        mvc.perform(get("/api/v1/lesson-attempts/" + attempt).header("Authorization", other.bearer()))
            .andExpect(status().isNotFound());
        mvc.perform(get("/api/v1/lesson-attempts/" + attempt).header("Authorization", user.bearer()))
            .andExpect(status().isOk());
    }

    @Test
    void dashboardSummarisesRealActivityOnly() throws Exception {
        mvc.perform(get("/api/v1/progress/summary").header("Authorization", user.bearer()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.completedLessons").value(0))
            .andExpect(jsonPath("$.totalAnswers").value(0))
            .andExpect(jsonPath("$.accuracyPercent").doesNotExist())
            .andExpect(jsonPath("$.averageScorePercent").doesNotExist())
            .andExpect(jsonPath("$.vocabulary.practiced").value(0))
            .andExpect(jsonPath("$.learningSeconds").value(0))
            .andExpect(jsonPath("$.nextLesson.code").value("pinyin-intro"));

        // Lesson 1 with one tone mistake (83 %, passed), lesson 2 with three tone mistakes (50 %, failed).
        player.pass(user.bearer(), "pinyin-intro", Set.of(1));
        player.pass(user.bearer(), "tones", Set.of(1, 2, 3));

        JsonNode summary = body(mvc.perform(get("/api/v1/progress/summary").header("Authorization", user.bearer()))
            .andReturn().getResponse());
        assertThat(summary.get("completedLessons").asInt()).isEqualTo(1);
        assertThat(summary.get("completedAttempts").asInt()).isEqualTo(2);
        assertThat(summary.get("totalAnswers").asInt()).isEqualTo(12);
        assertThat(summary.get("correctAnswers").asInt()).isEqualTo(8);
        assertThat(summary.get("incorrectAnswers").asInt()).isEqualTo(4);
        assertThat(summary.get("accuracyPercent").asInt()).isEqualTo(67);
        assertThat(summary.get("averageScorePercent").asInt()).isEqualTo(67);
        assertThat(summary.get("bestScorePercent").asInt()).isEqualTo(83);
        assertThat(summary.get("weakTopics")).hasSize(1);
        assertThat(summary.get("weakTopics").get(0).get("topic").asText()).isEqualTo("TONES");
        assertThat(summary.get("weakTopics").get(0).get("accuracyPercent").asInt()).isEqualTo(50);
        assertThat(summary.get("nextLesson").get("code").asText()).isEqualTo("tones");
        assertThat(summary.get("vocabulary").get("practiced").asInt()).isGreaterThan(0);
        assertThat(summary.get("recentAttempts").get(0).get("lessonCode").asText()).isEqualTo("tones");
        assertThat(summary.has("reviewLesson")).as("83 % is above the review threshold").isFalse();
        assertThat(summary.get("learningSeconds").asInt()).isGreaterThanOrEqualTo(0);
    }
}
