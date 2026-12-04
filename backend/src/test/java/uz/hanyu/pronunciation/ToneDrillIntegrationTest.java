package uz.hanyu.pronunciation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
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
import uz.hanyu.support.IntegrationTest;
import uz.hanyu.support.MutableClock;
import uz.hanyu.support.MutableClockConfig;

/** Phase 5: pinyin chart and tone trainer through the real API and PostgreSQL. */
@IntegrationTest
@Import(MutableClockConfig.class)
class ToneDrillIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcClient jdbc;
    @Autowired MutableClock clock;
    @Autowired ItemSealer sealer;

    AuthTestClient auth;

    @BeforeEach
    void setUp() {
        clock.set(Instant.parse("2026-12-04T06:00:00Z"));
        auth = new AuthTestClient(mvc, json);
    }

    final class Learner {
        final String email;
        String bearer;

        Learner() throws Exception {
            AuthTestClient.Session s = auth.register();
            email = s.email();
            bearer = s.bearer();
        }

        UUID id() {
            return jdbc.sql("SELECT id FROM users WHERE email = :e").param("e", email).query(UUID.class).single();
        }

        void relogin() throws Exception {
            bearer = auth.login(email, AuthTestClient.PASSWORD).bearer();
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

        JsonNode drill(String type, int count) throws Exception {
            return ok(get("/api/v1/tones/drill").param("type", type).param("count", String.valueOf(count)), null);
        }

        MockHttpServletResponse answer(String token, String choice) throws Exception {
            return send(post("/api/v1/tones/answers"), Map.of("token", token, "choice", choice, "responseMs", 1800));
        }

        JsonNode answerOk(String token, String choice) throws Exception {
            MockHttpServletResponse r = answer(token, choice);
            assertThat(r.getStatus()).as(r.getContentAsString(StandardCharsets.UTF_8)).isEqualTo(200);
            return json.readTree(r.getContentAsString(StandardCharsets.UTF_8));
        }
    }

    private static String code(MockHttpServletResponse r) throws Exception {
        return new ObjectMapper().readTree(r.getContentAsString(StandardCharsets.UTF_8)).path("code").asText();
    }

    private DrillItem open(JsonNode question) {
        return sealer.open(question.get("token").asText());
    }

    // ---- chart -------------------------------------------------------------------------------

    @Test
    void chartIsPublicCompleteAndOnlyUsesMonophonicExamples() throws Exception {
        MockHttpServletResponse r = mvc.perform(get("/api/v1/pinyin/chart")).andReturn().getResponse();
        assertThat(r.getStatus()).isEqualTo(200);
        assertThat(r.getHeader("Cache-Control")).contains("max-age");
        JsonNode chart = json.readTree(r.getContentAsString(StandardCharsets.UTF_8));
        assertThat(chart.get("initials")).hasSize(22);
        assertThat(chart.get("finals")).hasSize(36);
        assertThat(chart.get("syllables").size()).isEqualTo(412);
        assertThat(chart.get("examples").asInt()).isEqualTo(793);

        JsonNode ma = null;
        for (JsonNode s : chart.get("syllables")) if (s.get("syllable").asText().equals("ma")) ma = s;
        assertThat(ma).isNotNull();
        assertThat(ma.get("initial").asText()).isEqualTo("m");
        assertThat(ma.get("fin").asText()).isEqualTo("a");
        assertThat(ma.get("tones").get(0).get("pinyin").asText()).isEqualTo("mā");
        assertThat(ma.get("tones").get(0).get("hanzi").asText()).isEqualTo("妈");

        // every example character has exactly one reading in the seed, so TTS says the intended tone
        int multi = jdbc.sql("SELECT count(*) FROM (SELECT hanzi FROM pinyin_tone_examples GROUP BY hanzi HAVING count(*) > 1) x")
            .query(Integer.class).single();
        assertThat(multi).isZero();
    }

    @Test
    void tonePairBankCoversAllTwentyCombinations() throws Exception {
        JsonNode r = json.readTree(mvc.perform(get("/api/v1/pinyin/tone-pairs")).andReturn().getResponse()
            .getContentAsString(StandardCharsets.UTF_8));
        Set<String> patterns = new HashSet<>();
        r.get("words").forEach(w -> patterns.add(w.get("tone1").asInt() + "-" + w.get("tone2").asInt()));
        assertThat(patterns).hasSize(20);
        r.get("words").forEach(w -> assertThat(w.get("hanzi").asText()).doesNotContain("一").doesNotContain("不"));
    }

    // ---- drills ------------------------------------------------------------------------------

    @Test
    void drillsRequireSignIn() throws Exception {
        assertThat(mvc.perform(get("/api/v1/tones/drill").param("type", "TONE_ID")).andReturn().getResponse().getStatus())
            .isEqualTo(401);
        assertThat(mvc.perform(get("/api/v1/tones/stats")).andReturn().getResponse().getStatus()).isEqualTo(401);
    }

    @Test
    void questionsNeverContainTheAnswer() throws Exception {
        Learner l = new Learner();
        for (String type : List.of("TONE_ID", "MINIMAL_PAIR", "TONE_PAIR", "PINYIN_DICTATION")) {
            JsonNode set = l.drill(type, 10);
            assertThat(set.get("questions")).as(type).hasSize(10);
            Set<String> speaks = new HashSet<>();
            for (JsonNode q : set.get("questions")) {
                assertThat(q.has("expected")).isFalse();
                assertThat(q.has("answer")).isFalse();
                String raw = q.toString();
                DrillItem item = open(q);
                assertThat(item.type()).isEqualTo(type);
                assertThat(item.userId()).isEqualTo(l.id());
                // the token is opaque: neither the answer nor the item is readable from it
                String sealed = new String(java.util.Base64.getUrlDecoder().decode(q.get("token").asText()),
                    StandardCharsets.ISO_8859_1);
                assertThat(sealed).doesNotContain("expected").doesNotContain("\"" + item.expected() + "\"");
                assertThat(item.options()).contains(item.expected());
                assertThat(q.get("options")).hasSize(item.options().size());
                assertThat(q.get("speak").asText()).isNotBlank();
                speaks.add(q.get("speak").asText());
                if (type.equals("MINIMAL_PAIR")) assertThat(q.get("options")).hasSize(2);
                if (type.equals("TONE_PAIR")) assertThat(q.get("options")).hasSize(4);
                if (type.equals("TONE_PAIR") && item.expected().equals("3-3")) {
                    assertThat(item.options()).doesNotContain("2-3");
                }
                if (type.equals("PINYIN_DICTATION")) {
                    assertThat(q.get("options").size()).isBetween(2, 4);
                    // all options carry the same tone; only the sounds differ
                    char tone = item.expected().charAt(item.expected().length() - 1);
                    item.options().forEach(o -> assertThat(o.charAt(o.length() - 1)).isEqualTo(tone));
                }
                assertThat(raw).doesNotContain("\"" + item.expected() + "\":");
            }
            assertThat(speaks).as("no repeated items in one set").hasSize(10);
        }
        assertThat(l.send(get("/api/v1/tones/drill").param("type", "NOPE"), null).getStatus()).isEqualTo(400);
        assertThat(l.send(get("/api/v1/tones/drill").param("type", "TONE_ID").param("count", "21"), null).getStatus())
            .isEqualTo(400);
    }

    @Test
    void answersAreGradedStoredOnceAndCountTowardsTheStreak() throws Exception {
        Learner l = new Learner();
        JsonNode q = l.drill("TONE_ID", 1).get("questions").get(0);
        DrillItem item = open(q);
        String wrong = item.options().stream().filter(o -> !o.equals(item.expected())).findFirst().orElseThrow();

        JsonNode result = l.answerOk(q.get("token").asText(), wrong);
        assertThat(result.get("correct").asBoolean()).isFalse();
        assertThat(result.get("expected").asText()).isEqualTo(item.expected());
        assertThat(result.get("hanzi").asText()).isEqualTo(q.get("speak").asText());
        assertThat(result.get("pinyin").asText()).isNotBlank();
        assertThat(result.get("glossEn").asText()).isNotBlank();

        MockHttpServletResponse again = l.answer(q.get("token").asText(), item.expected());
        assertThat(again.getStatus()).isEqualTo(409);
        assertThat(code(again)).isEqualTo("ALREADY_ANSWERED");

        JsonNode q2 = l.drill("MINIMAL_PAIR", 1).get("questions").get(0);
        DrillItem item2 = open(q2);
        JsonNode r2 = l.answerOk(q2.get("token").asText(), item2.expected());
        assertThat(r2.get("correct").asBoolean()).isTrue();
        assertThat(r2.get("expectedLabel").asText()).matches(".*[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ].*");

        assertThat(jdbc.sql("SELECT count(*) FROM tone_drill_attempts WHERE user_id = :u").param("u", l.id())
            .query(Integer.class).single()).isEqualTo(2);
        assertThat(jdbc.sql("SELECT exercise_answers FROM user_daily_activity WHERE user_id = :u").param("u", l.id())
            .query(Integer.class).single()).isEqualTo(2);
        JsonNode streak = l.ok(get("/api/v1/srs/streak"), null);
        assertThat(streak.get("current").asInt()).isEqualTo(1);
    }

    @Test
    void tamperedForeignExpiredAndInvalidChoicesAreRejected() throws Exception {
        Learner a = new Learner();
        Learner b = new Learner();
        JsonNode q = a.drill("TONE_PAIR", 1).get("questions").get(0);
        String token = q.get("token").asText();
        DrillItem item = open(q);

        // another learner cannot answer (or learn anything from) a's item
        MockHttpServletResponse foreign = b.answer(token, item.expected());
        assertThat(foreign.getStatus()).isEqualTo(400);
        assertThat(code(foreign)).isEqualTo("DRILL_ITEM_INVALID");
        assertThat(foreign.getContentAsString(StandardCharsets.UTF_8)).doesNotContain(item.expected());

        // flipping one character breaks the GCM tag
        char[] chars = token.toCharArray();
        int mid = chars.length / 2;
        chars[mid] = chars[mid] == 'A' ? 'B' : 'A';
        assertThat(code(a.answer(new String(chars), item.expected()))).isEqualTo("DRILL_ITEM_INVALID");
        assertThat(code(a.answer("not-a-token", item.expected()))).isEqualTo("DRILL_ITEM_INVALID");

        // a forged item for the right user but built by the client does not open either
        assertThat(code(a.answer(java.util.Base64.getUrlEncoder().encodeToString(
            ("{\"userId\":\"" + a.id() + "\",\"expected\":\"1-1\"}").getBytes(StandardCharsets.UTF_8)), "1-1")))
            .isEqualTo("DRILL_ITEM_INVALID");

        MockHttpServletResponse bad = a.answer(token, "9-9");
        assertThat(bad.getStatus()).isEqualTo(400);
        assertThat(code(bad)).isEqualTo("INVALID_ANSWER");

        clock.advance(Duration.ofHours(25));
        a.relogin();
        MockHttpServletResponse expired = a.answer(token, item.expected());
        assertThat(code(expired)).isEqualTo("DRILL_ITEM_EXPIRED");
        assertThat(jdbc.sql("SELECT count(*) FROM tone_drill_attempts").query(Integer.class).single())
            .isGreaterThanOrEqualTo(0);
        assertThat(jdbc.sql("SELECT count(*) FROM tone_drill_attempts WHERE user_id IN (:u)")
            .param("u", List.of(a.id(), b.id())).query(Integer.class).single()).isZero();
    }

    @Test
    void tonePairThreeThreeExplainsTheToneChange() throws Exception {
        Learner l = new Learner();
        // pick sets until a 3-3 word comes up (weights are equal for a new learner: 1/20 per item)
        for (int i = 0; i < 40; i++) {
            for (JsonNode q : l.drill("TONE_PAIR", 20).get("questions")) {
                DrillItem item = open(q);
                if (!item.expected().equals("3-3")) continue;
                JsonNode r = l.answerOk(q.get("token").asText(), "3-3");
                assertThat(r.get("correct").asBoolean()).isTrue();
                assertThat(r.get("note").asText()).isEqualTo("THIRD_TONE_SANDHI");
                assertThat(r.get("pinyin").asText()).contains(" ");
                return;
            }
        }
        throw new AssertionError("no 3-3 item in 800 questions");
    }

    @Test
    void statsShowAccuracyConfusionPairsAndMilestone() throws Exception {
        Learner l = new Learner();
        Learner other = new Learner();
        // 30 minimal pairs: always pick the wrong option when the answer is tone 3, else correct
        int answered = 0;
        int wrongCount = 0;
        while (answered < 30) {
            for (JsonNode q : l.drill("MINIMAL_PAIR", 10).get("questions")) {
                if (answered == 30) break;
                DrillItem item = open(q);
                String choice = item.expected();
                if (item.expected().equals("3")) {
                    choice = item.options().stream().filter(o -> !o.equals("3")).findFirst().orElseThrow();
                    wrongCount++;
                }
                l.answerOk(q.get("token").asText(), choice);
                answered++;
            }
        }
        for (JsonNode q : l.drill("TONE_PAIR", 5).get("questions")) {
            l.answerOk(q.get("token").asText(), open(q).expected());
        }
        JsonNode s = l.ok(get("/api/v1/tones/stats"), null);
        assertThat(s.get("overall").get("answers").asInt()).isEqualTo(35);
        assertThat(s.get("overall").get("correct").asInt()).isEqualTo(35 - wrongCount);
        assertThat(s.get("byType").get("MINIMAL_PAIR").get("answers").asInt()).isEqualTo(30);
        assertThat(s.get("byType").get("TONE_PAIR").get("percent").asInt()).isEqualTo(100);
        assertThat(s.get("byType").get("TONE_ID").get("answers").asInt()).isZero();
        assertThat(s.get("byType").get("TONE_ID").has("percent")).isFalse();
        assertThat(s.get("byPair")).hasSize(20);
        int pairAnswers = 0;
        for (JsonNode p : s.get("byPair")) pairAnswers += p.get("answers").asInt();
        assertThat(pairAnswers).isEqualTo(5);
        if (wrongCount > 0) {
            assertThat(s.get("byTone").get("3").get("correct").asInt()).isZero();
            int confused = 0;
            for (JsonNode c : s.get("confusion").get("3")) confused += c.asInt();
            assertThat(confused).isEqualTo(wrongCount);
        }
        JsonNode m = s.get("minimalPairs");
        assertThat(m.get("answers").asInt()).isEqualTo(30);
        assertThat(m.get("required").asInt()).isEqualTo(30);
        int pct = (int) Math.round(100.0 * (30 - wrongCount) / 30);
        assertThat(m.get("percent").asInt()).isEqualTo(pct);
        assertThat(m.get("reached").asBoolean()).isEqualTo(pct >= 80);
        if (wrongCount >= 5) assertThat(s.get("weakTones").get(0).asText()).isEqualTo("3");

        // isolation: the other learner sees nothing
        JsonNode empty = other.ok(get("/api/v1/tones/stats"), null);
        assertThat(empty.get("overall").get("answers").asInt()).isZero();
        assertThat(empty.get("minimalPairs").get("reached").asBoolean()).isFalse();
    }

    @Test
    void selectionLeansTowardsTheWeakTone() throws Exception {
        Learner l = new Learner();
        UUID id = l.id();
        // history: tone 2 answered wrong 40 times, the others right 40 times each
        for (int t = 1; t <= 4; t++) {
            for (int i = 0; i < 40; i++) {
                jdbc.sql("""
                        INSERT INTO tone_drill_attempts (user_id, drill_type, item, expected, chosen, correct, item_id,
                                                         local_date, created_at)
                        VALUES (:u, 'TONE_ID', 'ma' || :t, :t, :c, :ok, gen_random_uuid(), DATE '2026-12-01', now())""")
                    .param("u", id).param("t", String.valueOf(t)).param("c", t == 2 ? "3" : String.valueOf(t))
                    .param("ok", t != 2).update();
            }
        }
        JsonNode set = l.drill("TONE_ID", 20);
        assertThat(set.get("focus").get("2").asInt()).isGreaterThan(50);
        int tone2 = 0;
        for (JsonNode q : set.get("questions")) if (open(q).expected().equals("2")) tone2++;
        assertThat(tone2).isGreaterThanOrEqualTo(6); // expected ~12 of 20; 6 or fewer has probability < 0.1%
    }
}
