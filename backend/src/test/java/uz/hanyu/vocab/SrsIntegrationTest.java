package uz.hanyu.vocab;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import uz.hanyu.support.AuthTestClient;
import uz.hanyu.support.AuthTestClient.Session;
import uz.hanyu.support.IntegrationTest;
import uz.hanyu.support.MutableClock;
import uz.hanyu.support.MutableClockConfig;
import uz.hanyu.vocab.srs.Fsrs;

/**
 * Phase 4 completion criteria through the real API and PostgreSQL, travelling in time with a mutable
 * clock: learn new words, review them when due, get personal FSRS scheduling, see real retention.
 */
@IntegrationTest
@Import(MutableClockConfig.class)
class SrsIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcClient jdbc;
    @Autowired MutableClock clock;

    AuthTestClient auth;

    @BeforeEach
    void setUp() {
        clock.set(Instant.parse("2026-12-04T06:00:00Z")); // 11:00 in Tashkent
        auth = new AuthTestClient(mvc, json);
    }

    // ---- helpers ------------------------------------------------------------------------------

    /** A signed-in learner; the session is refreshed after time travel because access tokens expire. */
    final class Learner {
        final String email;
        final String timezone;
        String bearer;

        Learner(String timezone) throws Exception {
            Session s = auth.register();
            this.email = s.email();
            this.timezone = timezone;
            this.bearer = s.bearer();
            send(put("/api/v1/me/profile"), Map.of("displayName", "Ali", "interfaceLanguage", "uz",
                "timezone", timezone, "learningGoal", "LIVE_IN_CHINA"));
        }

        void relogin() throws Exception {
            bearer = auth.login(email, AuthTestClient.PASSWORD).bearer();
        }

        UUID id() {
            return jdbc.sql("SELECT id FROM users WHERE email = :e").param("e", email).query(UUID.class).single();
        }

        MockHttpServletResponse send(MockHttpServletRequestBuilder req, Object body) throws Exception {
            req.header("Authorization", bearer);
            if (body != null) req.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body));
            return mvc.perform(req).andReturn().getResponse();
        }

        JsonNode ok(MockHttpServletRequestBuilder req, Object body) throws Exception {
            MockHttpServletResponse r = send(req, body);
            if (r.getStatus() >= 300) throw new AssertionError(r.getStatus() + " " + r.getContentAsString(StandardCharsets.UTF_8));
            return json.readTree(r.getContentAsString(StandardCharsets.UTF_8));
        }

        JsonNode queue() throws Exception {
            return ok(get("/api/v1/srs/queue"), null);
        }

        JsonNode rate(String vocabularyId, String rating) throws Exception {
            return ok(post("/api/v1/srs/reviews"), Map.of("clientReviewId", UUID.randomUUID().toString(),
                "vocabularyId", vocabularyId, "rating", rating, "durationMs", 4000));
        }

        void dailyNewWords(int n) throws Exception {
            ok(put("/api/v1/me/daily-goal"), Map.of("vocabularyMinutes", 10, "pronunciationMinutes", 10,
                "listeningMinutes", 10, "speakingMinutes", 10, "conversationMinutes", 10, "newWordsPerDay", n));
        }
    }

    private void travel(Duration d, Learner... learners) throws Exception {
        clock.advance(d);
        for (Learner l : learners) l.relogin();
    }

    private static List<String> ids(JsonNode queue, String kind) {
        List<String> out = new ArrayList<>();
        queue.get("cards").forEach(c -> {
            if (kind == null || kind.equals(c.get("kind").asText())) out.add(c.get("vocabularyId").asText());
        });
        return out;
    }

    // ---- dictionary --------------------------------------------------------------------------

    @Test
    void dictionaryIsPublicSearchableAndReusesTheVerifiedRows() throws Exception {
        for (String q : List.of("nihao", "ni hao", "nǐ hǎo", "NI HAO", "你好", "salom", "hello")) {
            JsonNode r = json.readTree(mvc.perform(get("/api/v1/vocabulary").param("q", q)).andReturn().getResponse()
                .getContentAsString(StandardCharsets.UTF_8));
            assertThat(r.get("words").get(0).get("hanzi").asText()).as(q).isEqualTo("你好");
        }
        JsonNode nv = json.readTree(mvc.perform(get("/api/v1/vocabulary").param("q", "nv")).andReturn().getResponse()
            .getContentAsString(StandardCharsets.UTF_8));
        assertThat(nv.get("words").get(0).get("hanzi").asText()).isEqualTo("女");
        JsonNode nu = json.readTree(mvc.perform(get("/api/v1/vocabulary").param("q", "nǚ")).andReturn().getResponse()
            .getContentAsString(StandardCharsets.UTF_8));
        assertThat(nu.get("words").get(0).get("hanzi").asText()).isEqualTo("女");

        JsonNode numbers = json.readTree(mvc.perform(get("/api/v1/vocabulary").param("category", "NUMBERS").param("limit", "200"))
            .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8));
        assertThat(numbers.get("total").asInt()).isEqualTo(16);
        numbers.get("words").forEach(w -> assertThat(w.get("category").asText()).isEqualTo("NUMBERS"));

        JsonNode all = json.readTree(mvc.perform(get("/api/v1/vocabulary/all")).andReturn().getResponse()
            .getContentAsString(StandardCharsets.UTF_8));
        assertThat(all).hasSize(131);
        all.forEach(w -> {
            assertThat(w.get("category").asText()).isNotBlank();
            assertThat(w.get("reviewStatus").asText()).isEqualTo("SOURCE_VERIFIED");
        });
        JsonNode cats = json.readTree(mvc.perform(get("/api/v1/vocabulary/categories")).andReturn().getResponse()
            .getContentAsString(StandardCharsets.UTF_8));
        int sum = 0;
        for (JsonNode c : cats) sum += c.get("wordCount").asInt();
        assertThat(sum).isEqualTo(131);
        assertThat(jdbc.sql("SELECT count(*) FROM vocabulary").query(Integer.class).single()).as("no duplicates").isEqualTo(131);
        assertThat(mvc.perform(get("/api/v1/vocabulary/" + UUID.randomUUID())).andReturn().getResponse().getStatus()).isEqualTo(404);
    }

    // ---- learning and scheduling -------------------------------------------------------------

    @Test
    void learnNewWordsThenReviewThemWhenDueWithFsrsScheduling() throws Exception {
        Learner l = new Learner("Asia/Tashkent");
        JsonNode q = l.queue();
        assertThat(q.get("localDate").asText()).isEqualTo("2026-12-04");
        assertThat(q.get("counts").get("newCards").asInt()).isEqualTo(10);
        assertThat(ids(q, "NEW")).hasSize(10);
        JsonNode first = q.get("cards").get(0);
        assertThat(first.get("word").get("hanzi").asText()).isNotBlank();
        assertThat(first.get("previews").get("AGAIN").asLong()).isEqualTo(60);
        assertThat(first.get("previews").get("GOOD").asLong()).isEqualTo(600);
        assertThat(jdbc.sql("SELECT count(*) FROM user_vocabulary_progress WHERE user_id = :u").param("u", l.id())
            .query(Integer.class).single()).as("fetching the queue changes nothing").isZero();

        String word = first.get("vocabularyId").asText();
        JsonNode r1 = l.rate(word, "GOOD");
        assertThat(r1.get("wasNew").asBoolean()).isTrue();
        assertThat(r1.get("state").asText()).isEqualTo("LEARNING");
        assertThat(r1.get("intervalSeconds").asLong()).isEqualTo(600);

        // Still in learning: shown again within the learn-ahead window, and no longer offered as NEW.
        JsonNode q2 = l.queue();
        assertThat(ids(q2, "LEARNING")).containsExactly(word);
        assertThat(ids(q2, "NEW")).doesNotContain(word).hasSize(9);

        travel(Duration.ofMinutes(10), l);
        JsonNode r2 = l.rate(word, "GOOD");
        assertThat(r2.get("state").asText()).isEqualTo("REVIEW");
        long firstInterval = r2.get("intervalSeconds").asLong();
        assertThat(firstInterval).isGreaterThanOrEqualTo(86_400);

        // Matches the reference algorithm for the same two ratings.
        Fsrs fsrs = Fsrs.defaults(false);
        Instant t0 = Instant.parse("2026-12-04T06:00:00Z");
        Fsrs.Card c = fsrs.review(Fsrs.Card.fresh(t0), Fsrs.Rating.GOOD, t0, 0).card();
        c = fsrs.review(c, Fsrs.Rating.GOOD, t0.plus(Duration.ofMinutes(10)), 0).card();
        assertThat(r2.get("stability").asDouble()).isEqualTo(c.stability());
        assertThat(Instant.parse(r2.get("dueAt").asText())).isEqualTo(c.due());

        // Not due today; due once its day comes.
        assertThat(ids(l.queue(), "REVIEW")).doesNotContain(word);
        travel(Duration.ofSeconds(firstInterval), l);
        assertThat(ids(l.queue(), "REVIEW")).contains(word);
        JsonNode r3 = l.rate(word, "GOOD");
        assertThat(r3.get("intervalSeconds").asLong()).as("intervals grow").isGreaterThan(firstInterval);
        assertThat(r3.get("retrievability").asDouble()).isBetween(0.8, 1.0);

        // Forgetting a review card: relearning + lapse.
        travel(Duration.ofSeconds(r3.get("intervalSeconds").asLong()), l);
        JsonNode lapse = l.rate(word, "AGAIN");
        assertThat(lapse.get("state").asText()).isEqualTo("RELEARNING");
        assertThat(lapse.get("lapses").asInt()).isEqualTo(1);
        assertThat(lapse.get("intervalSeconds").asLong()).isEqualTo(600);
        assertThat(jdbc.sql("SELECT count(*) FROM vocabulary_reviews WHERE user_id = :u").param("u", l.id())
            .query(Integer.class).single()).isEqualTo(4);
    }

    @Test
    void dailyNewWordGoalIsRespectedAndResetsAtTheLocalDayBoundary() throws Exception {
        Learner l = new Learner("Asia/Tashkent");
        l.dailyNewWords(3);
        JsonNode q = l.queue();
        assertThat(ids(q, "NEW")).hasSize(3);
        for (String id : ids(q, "NEW")) l.rate(id, "EASY");
        JsonNode after = l.queue();
        assertThat(ids(after, "NEW")).isEmpty();
        assertThat(after.get("counts").get("newIntroducedToday").asInt()).isEqualTo(3);

        // 03:59 next morning in Tashkent (22:59Z) is still "today"; 04:00 starts a new learning day.
        clock.set(Instant.parse("2026-12-04T22:59:00Z"));
        l.relogin();
        assertThat(ids(l.queue(), "NEW")).isEmpty();
        clock.set(Instant.parse("2026-12-04T23:00:00Z"));
        l.relogin();
        JsonNode nextDay = l.queue();
        assertThat(nextDay.get("localDate").asText()).isEqualTo("2026-12-05");
        assertThat(ids(nextDay, "NEW")).hasSize(3);
    }

    @Test
    void eachLearnerGetsTheirOwnTodayAcrossTimeZones() throws Exception {
        clock.set(Instant.parse("2026-12-04T22:30:00Z")); // Tashkent 03:30 (5th), Los Angeles 14:30 (4th)
        Learner tashkent = new Learner("Asia/Tashkent");
        Learner la = new Learner("America/Los_Angeles");
        tashkent.dailyNewWords(2);
        la.dailyNewWords(2);
        assertThat(tashkent.queue().get("localDate").asText()).isEqualTo("2026-12-04");
        assertThat(la.queue().get("localDate").asText()).isEqualTo("2026-12-04");
        for (Learner l : List.of(tashkent, la)) for (String id : ids(l.queue(), "NEW")) l.rate(id, "EASY");

        travel(Duration.ofHours(1), tashkent, la); // 23:30Z: Tashkent 04:30 → new day; Los Angeles 15:30 → same day
        JsonNode t = tashkent.queue();
        JsonNode a = la.queue();
        assertThat(t.get("localDate").asText()).isEqualTo("2026-12-05");
        assertThat(ids(t, "NEW")).hasSize(2);
        assertThat(a.get("localDate").asText()).isEqualTo("2026-12-04");
        assertThat(ids(a, "NEW")).isEmpty();
        assertThat(Instant.parse(a.get("dayEndsAt").asText())).isEqualTo(Instant.parse("2026-12-05T12:00:00Z")); // 04:00 PST
    }

    // ---- safety ------------------------------------------------------------------------------

    @Test
    void reviewsAreIdempotentByClientId() throws Exception {
        Learner l = new Learner("Asia/Tashkent");
        String word = ids(l.queue(), "NEW").get(0);
        Map<String, Object> body = Map.of("clientReviewId", UUID.randomUUID().toString(), "vocabularyId", word, "rating", "GOOD");
        JsonNode first = l.ok(post("/api/v1/srs/reviews"), body);
        JsonNode again = l.ok(post("/api/v1/srs/reviews"), body);
        assertThat(first.get("replayed").asBoolean()).isFalse();
        assertThat(again.get("replayed").asBoolean()).isTrue();
        assertThat(again.get("reviewId").asText()).isEqualTo(first.get("reviewId").asText());
        assertThat(again.get("dueAt").asText()).isEqualTo(first.get("dueAt").asText());
        assertThat(jdbc.sql("SELECT reps FROM user_vocabulary_progress WHERE user_id = :u").param("u", l.id())
            .query(Integer.class).single()).isEqualTo(1);
    }

    @Test
    void progressSessionsAndReviewsAreIsolatedPerUser() throws Exception {
        Learner a = new Learner("Asia/Tashkent");
        Learner b = new Learner("Asia/Tashkent");
        String session = a.ok(post("/api/v1/srs/sessions"), Map.of("mode", "DAILY")).get("id").asText();
        String word = ids(a.queue(), "NEW").get(0);
        a.ok(post("/api/v1/srs/reviews"), Map.of("clientReviewId", UUID.randomUUID().toString(), "vocabularyId", word,
            "rating", "GOOD", "sessionId", session));

        assertThat(b.send(get("/api/v1/srs/sessions/" + session), null).getStatus()).isEqualTo(404);
        assertThat(b.send(post("/api/v1/srs/sessions/" + session + "/finish"), Map.of("activeSeconds", 5)).getStatus()).isEqualTo(404);
        assertThat(b.send(post("/api/v1/srs/reviews"), Map.of("clientReviewId", UUID.randomUUID().toString(),
            "vocabularyId", word, "rating", "GOOD", "sessionId", session)).getStatus()).isEqualTo(404);
        assertThat(b.ok(get("/api/v1/srs/progress"), null)).isEmpty();
        assertThat(ids(b.queue(), "NEW")).contains(word);
        assertThat(b.ok(get("/api/v1/srs/stats"), null).get("totalReviews").asInt()).isZero();
        assertThat(mvc.perform(get("/api/v1/srs/queue")).andReturn().getResponse().getStatus()).isEqualTo(401);
    }

    @Test
    void sessionsCountRatingsAndCannotBeReused() throws Exception {
        Learner l = new Learner("Asia/Tashkent");
        String session = l.ok(post("/api/v1/srs/sessions"), Map.of("mode", "DAILY")).get("id").asText();
        List<String> words = ids(l.queue(), "NEW");
        String[] ratings = {"AGAIN", "HARD", "GOOD", "EASY"};
        for (int i = 0; i < 4; i++) {
            l.ok(post("/api/v1/srs/reviews"), Map.of("clientReviewId", UUID.randomUUID().toString(),
                "vocabularyId", words.get(i), "rating", ratings[i], "sessionId", session));
        }
        travel(Duration.ofMinutes(3), l);
        JsonNode done = l.ok(post("/api/v1/srs/sessions/" + session + "/finish"), Map.of("activeSeconds", 9999));
        assertThat(done.get("newCount").asInt()).isEqualTo(4);
        assertThat(done.get("againCount").asInt()).isEqualTo(1);
        assertThat(done.get("easyCount").asInt()).isEqualTo(1);
        assertThat(done.get("activeSeconds").asInt()).as("clamped to wall-clock time").isLessThanOrEqualTo(185);
        assertThat(l.send(post("/api/v1/srs/sessions/" + session + "/finish"), Map.of("activeSeconds", 1)).getStatus()).isEqualTo(409);
        MockHttpServletResponse closed = l.send(post("/api/v1/srs/reviews"), Map.of("clientReviewId", UUID.randomUUID().toString(),
            "vocabularyId", words.get(5), "rating", "GOOD", "sessionId", session));
        assertThat(closed.getStatus()).isEqualTo(409);
        assertThat(closed.getContentAsString()).contains("SESSION_CLOSED");
    }

    @Test
    void validationRejectsBadRatingsAndUnknownWords() throws Exception {
        Learner l = new Learner("Asia/Tashkent");
        String word = ids(l.queue(), "NEW").get(0);
        assertThat(l.send(post("/api/v1/srs/reviews"), Map.of("clientReviewId", UUID.randomUUID().toString(),
            "vocabularyId", word, "rating", "PERFECT")).getStatus()).isEqualTo(400);
        assertThat(l.send(post("/api/v1/srs/reviews"), Map.of("vocabularyId", word, "rating", "GOOD")).getStatus()).isEqualTo(400);
        assertThat(l.send(post("/api/v1/srs/reviews"), Map.of("clientReviewId", UUID.randomUUID().toString(),
            "vocabularyId", UUID.randomUUID().toString(), "rating", "GOOD")).getStatus()).isEqualTo(404);
        assertThat(l.send(get("/api/v1/srs/queue").param("mode", "ALL"), null).getStatus()).isEqualTo(400);
    }

    // ---- difficult words ---------------------------------------------------------------------

    @Test
    void difficultWordsComeFromLapsesDifficultyOrTheLearnersFlag() throws Exception {
        Learner l = new Learner("Asia/Tashkent");
        List<String> words = ids(l.queue(), "NEW");
        String notStarted = words.get(5);
        MockHttpServletResponse r = l.send(put("/api/v1/srs/words/" + notStarted + "/difficult"), Map.of("flagged", true));
        assertThat(r.getStatus()).isEqualTo(409);
        assertThat(r.getContentAsString()).contains("WORD_NOT_STARTED");

        String flagged = words.get(0);
        String hard = words.get(1);
        String easy = words.get(2);
        l.rate(flagged, "EASY");
        l.rate(easy, "EASY");
        for (int i = 0; i < 4; i++) l.rate(hard, "AGAIN"); // difficulty climbs towards 10
        JsonNode p = l.ok(put("/api/v1/srs/words/" + flagged + "/difficult"), Map.of("flagged", true));
        assertThat(p.get("flaggedDifficult").asBoolean()).isTrue();

        List<String> difficult = ids(l.ok(get("/api/v1/srs/queue").param("mode", "DIFFICULT"), null), null);
        assertThat(difficult).contains(flagged, hard).doesNotContain(easy, notStarted);
        assertThat(l.ok(get("/api/v1/srs/stats"), null).get("difficult").asInt()).isEqualTo(2);

        l.ok(put("/api/v1/srs/words/" + flagged + "/difficult"), Map.of("flagged", false));
        assertThat(ids(l.ok(get("/api/v1/srs/queue").param("mode", "DIFFICULT"), null), null)).doesNotContain(flagged);
    }

    @Test
    void cardsEndpointServesChosenWordsNewOrKnown() throws Exception {
        Learner l = new Learner("Asia/Tashkent");
        List<String> words = ids(l.queue(), "NEW");
        l.rate(words.get(0), "EASY");
        JsonNode cards = l.ok(get("/api/v1/srs/cards").param("ids", words.get(0) + "," + words.get(1)), null);
        assertThat(cards.get("cards").get(0).get("kind").asText()).isEqualTo("REVIEW");
        assertThat(cards.get("cards").get(1).get("kind").asText()).isEqualTo("NEW");
    }

    // ---- statistics and streak ---------------------------------------------------------------

    @Test
    void statisticsReportTrueRetentionForecastAndStreak() throws Exception {
        Learner l = new Learner("Asia/Tashkent");
        JsonNode empty = l.ok(get("/api/v1/srs/stats"), null);
        assertThat(empty.get("trueRetention30d").has("percent")).as("no data, no number").isFalse();
        assertThat(empty.get("notStarted").asInt()).isEqualTo(131);
        assertThat(empty.get("streak").get("current").asInt()).isZero();

        // Day 1: learn four words straight into Review.
        List<String> words = ids(l.queue(), "NEW").subList(0, 4);
        for (String w : words) l.rate(w, "EASY");
        JsonNode day1 = l.ok(get("/api/v1/srs/stats"), null);
        assertThat(day1.get("review").asInt()).isEqualTo(4);
        assertThat(day1.get("newToday").asInt()).isEqualTo(4);
        assertThat(day1.get("streak").get("current").asInt()).isEqualTo(1);
        assertThat(day1.get("streak").get("activeToday").asBoolean()).isTrue();
        assertThat(day1.get("forecast")).hasSize(7);
        assertThat(day1.get("forecast").get(0).get("date").asText()).isEqualTo("2026-12-04");
        Instant forecastEnd = Instant.parse("2026-12-10T23:00:00Z"); // 04:00 Tashkent on the 11th
        int expected = 0;
        for (JsonNode p : l.ok(get("/api/v1/srs/progress"), null)) {
            if (Instant.parse(p.get("dueAt").asText()).isBefore(forecastEnd)) expected++;
        }
        int forecastTotal = 0;
        for (JsonNode f : day1.get("forecast")) forecastTotal += f.get("due").asInt();
        assertThat(forecastTotal).isEqualTo(expected);

        // When due: recall three, forget one → true retention 3/4 = 75 %.
        JsonNode progress = l.ok(get("/api/v1/srs/progress"), null);
        Instant latest = Instant.MIN;
        for (JsonNode p : progress) {
            Instant d = Instant.parse(p.get("dueAt").asText());
            if (d.isAfter(latest)) latest = d;
        }
        clock.set(latest);
        l.relogin();
        l.rate(words.get(0), "GOOD");
        l.rate(words.get(1), "HARD");
        l.rate(words.get(2), "EASY");
        l.rate(words.get(3), "AGAIN");
        JsonNode later = l.ok(get("/api/v1/srs/stats"), null);
        assertThat(later.get("trueRetention7d").get("percent").asInt()).isEqualTo(75);
        assertThat(later.get("trueRetention7d").get("total").asInt()).isEqualTo(4);
        assertThat(later.get("ratingCounts").get("EASY").asInt()).isEqualTo(5);
        assertThat(later.get("totalReviews").asInt()).isEqualTo(8);
        assertThat(later.get("predictedRetentionPercent").asInt()).isBetween(80, 100);
        assertThat(later.get("averageSecondsPerReview").asInt()).isEqualTo(4);
        assertThat(later.get("streak").get("current").asInt()).as("a gap of several days resets the streak").isEqualTo(1);
        assertThat(later.get("streak").get("longest").asInt()).isEqualTo(1);
    }

    @Test
    void consecutiveDaysAndLessonWorkBuildTheStreak() throws Exception {
        Learner l = new Learner("Asia/Tashkent");
        String w = ids(l.queue(), "NEW").get(0);
        l.rate(w, "AGAIN");
        travel(Duration.ofDays(1), l);
        l.rate(ids(l.queue(), "NEW").get(0), "GOOD");
        assertThat(l.ok(get("/api/v1/srs/streak"), null).get("current").asInt()).isEqualTo(2);

        // Day 3 with no review yet: the streak is still alive (counted to yesterday) …
        travel(Duration.ofDays(1), l);
        JsonNode s3 = l.ok(get("/api/v1/srs/streak"), null);
        assertThat(s3.get("current").asInt()).isEqualTo(2);
        assertThat(s3.get("activeToday").asBoolean()).isFalse();
        // … and a lesson answer (Phase 3) counts as today's activity.
        String attempt = l.ok(post("/api/v1/lessons/pinyin-intro/attempts"), null).get("attemptId").asText();
        String exercise = jdbc.sql("""
                SELECT e.id::text FROM exercises e JOIN lessons x ON x.id = e.lesson_id
                WHERE x.code = 'pinyin-intro' AND e.part = 'PRACTICE' AND e.position = 1""").query(String.class).single();
        String optionId = jdbc.sql("""
                SELECT solution ->> 'optionId' FROM exercises WHERE id = CAST(:id AS uuid)""").param("id", exercise)
            .query(String.class).single();
        l.ok(post("/api/v1/lesson-attempts/" + attempt + "/answers"),
            Map.of("exerciseId", exercise, "answer", Map.of("optionId", optionId)));
        JsonNode s3b = l.ok(get("/api/v1/srs/streak"), null);
        assertThat(s3b.get("current").asInt()).isEqualTo(3);
        assertThat(s3b.get("activeToday").asBoolean()).isTrue();
        assertThat(s3b.get("longest").asInt()).isEqualTo(3);

        // Skipping a whole day breaks it.
        travel(Duration.ofDays(2), l);
        assertThat(l.ok(get("/api/v1/srs/streak"), null).get("current").asInt()).isZero();
        assertThat(l.ok(get("/api/v1/srs/streak"), null).get("longest").asInt()).isEqualTo(3);
    }

    @Test
    void concurrentFirstRatingsOfOneWordAreSerialised() throws Exception {
        Learner l = new Learner("Asia/Tashkent");
        String word = ids(l.queue(), "NEW").get(0);
        java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(4);
        List<java.util.concurrent.Future<Integer>> results = new ArrayList<>();
        for (int i = 0; i < 4; i++) {
            results.add(pool.submit(() -> l.send(post("/api/v1/srs/reviews"), Map.of("clientReviewId",
                UUID.randomUUID().toString(), "vocabularyId", word, "rating", "GOOD")).getStatus()));
        }
        for (var f : results) assertThat(f.get()).isEqualTo(200);
        pool.shutdown();
        assertThat(jdbc.sql("SELECT reps FROM user_vocabulary_progress WHERE user_id = :u AND vocabulary_id = CAST(:v AS uuid)")
            .param("u", l.id()).param("v", word).query(Integer.class).single()).isEqualTo(4);
        assertThat(jdbc.sql("SELECT count(*) FROM vocabulary_reviews WHERE user_id = :u").param("u", l.id())
            .query(Integer.class).single()).isEqualTo(4);
    }

    @Test
    void deletingAnAccountRemovesAllItsVocabularyData() throws Exception {
        Learner l = new Learner("Asia/Tashkent");
        String session = l.ok(post("/api/v1/srs/sessions"), Map.of("mode", "DAILY")).get("id").asText();
        l.ok(post("/api/v1/srs/reviews"), Map.of("clientReviewId", UUID.randomUUID().toString(),
            "vocabularyId", ids(l.queue(), "NEW").get(0), "rating", "GOOD", "sessionId", session));
        UUID id = l.id();
        jdbc.sql("DELETE FROM users WHERE id = :u").param("u", id).update();
        for (String table : List.of("user_vocabulary_progress", "vocabulary_reviews", "vocabulary_learning_sessions",
            "user_daily_activity")) {
            assertThat(jdbc.sql("SELECT count(*) FROM " + table + " WHERE user_id = :u").param("u", id)
                .query(Integer.class).single()).as(table).isZero();
        }
        assertThat(jdbc.sql("SELECT count(*) FROM vocabulary").query(Integer.class).single()).isEqualTo(131);
    }
}
