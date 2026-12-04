package uz.hanyu.learning;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import uz.hanyu.support.IntegrationTest;

/** Public course content and the integrity of the seeded, verified content. */
@IntegrationTest
class CourseContentIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcClient jdbc;

    @Test
    void listsTheBeginnerCourseWithoutAuthentication() throws Exception {
        mvc.perform(get("/api/v1/courses"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].code").value("zh-practical"))
            .andExpect(jsonPath("$[0].lessonCount").value(12));
    }

    @Test
    void courseShowsStagesLessonsAndPrerequisites() throws Exception {
        mvc.perform(get("/api/v1/courses/zh-practical"))
            .andExpect(status().isOk())
            .andExpect(header().string("Cache-Control", "max-age=300, public"))
            .andExpect(jsonPath("$.stages", hasSize(5)))
            .andExpect(jsonPath("$.stages[0].code").value("absolute-beginner"))
            .andExpect(jsonPath("$.stages[0].lessons", hasSize(12)))
            .andExpect(jsonPath("$.stages[0].lessons[0].code").value("pinyin-intro"))
            .andExpect(jsonPath("$.stages[0].lessons[0].prerequisites", hasSize(0)))
            .andExpect(jsonPath("$.stages[0].lessons[1].prerequisites[0]").value("pinyin-intro"))
            .andExpect(jsonPath("$.stages[0].lessons[11].prerequisites", hasSize(2)))
            .andExpect(jsonPath("$.stages[1].lessons", hasSize(0)));
    }

    @Test
    void lessonContainsVerifiedContentButNeverSolutions() throws Exception {
        String body = mvc.perform(get("/api/v1/lessons/pinyin-intro"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.titleZh").value("拼音"))
            .andExpect(jsonPath("$.objectivesUz", hasSize(3)))
            .andExpect(jsonPath("$.uzReviewStatus").value("DRAFT"))
            .andExpect(jsonPath("$.vocabulary[0].hanzi").value("妈"))
            .andExpect(jsonPath("$.vocabulary[0].pinyin").value("mā"))
            .andExpect(jsonPath("$.vocabulary[0].tones[0]").value(1))
            .andExpect(jsonPath("$.vocabulary[0].meaningEn").value("mom; mother"))
            .andExpect(jsonPath("$.vocabulary[*].reviewStatus", everyItem(is("SOURCE_VERIFIED"))))
            .andExpect(jsonPath("$.vocabulary[*].uzReviewStatus", everyItem(is("DRAFT"))))
            .andExpect(jsonPath("$.sections[3].kind").value("WORDS"))
            .andExpect(jsonPath("$.sections[3].words", hasSize(5)))
            .andExpect(jsonPath("$.sections[5].sentences[0].pinyin").value("Wǒ xuéxí Hànyǔ."))
            .andExpect(jsonPath("$.practice", hasSize(6)))
            .andExpect(jsonPath("$.assessment", hasSize(6)))
            .andExpect(jsonPath("$.practice[0].prompt.options", hasSize(4)))
            .andExpect(jsonPath("$.sources[?(@.code == 'CC-CEDICT')].license").value("CC BY-SA 4.0"))
            .andReturn().getResponse().getContentAsString();
        assertThat(body).doesNotContain("solution").doesNotContain("\"optionId\"").doesNotContain("sequences");
    }

    @Test
    void unknownLessonIs404AndBadCodeIs400() throws Exception {
        mvc.perform(get("/api/v1/lessons/no-such-lesson")).andExpect(status().isNotFound())
            .andExpect(jsonPath("$.code").value("NOT_FOUND"));
        mvc.perform(get("/api/v1/lessons/BAD_CODE!")).andExpect(status().isBadRequest());
    }

    @Test
    void wordExamplesAreReturned() throws Exception {
        mvc.perform(get("/api/v1/lessons/introductions"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.vocabulary[?(@.hanzi == '乌兹别克斯坦')].pinyin").value("Wū zī bié kè sī tǎn"))
            .andExpect(jsonPath("$.vocabulary[?(@.hanzi == '乌兹别克斯坦')].examples[0].hanzi").value("我是乌兹别克斯坦人。"))
            .andExpect(jsonPath("$.vocabulary[?(@.hanzi == '你')].hsk3Level").value(1));
    }

    // ---- integrity of the seeded content ------------------------------------------------------

    @Test
    void everyChineseRowIsSourceVerifiedAndEveryUzbekRowIsHonestlyDraft() {
        assertThat(jdbc.sql("SELECT count(*) FROM vocabulary WHERE review_status <> 'SOURCE_VERIFIED' OR verified_at IS NULL")
            .query(Integer.class).single()).isZero();
        assertThat(jdbc.sql("SELECT count(*) FROM sentences WHERE review_status <> 'SOURCE_VERIFIED'")
            .query(Integer.class).single()).isZero();
        assertThat(jdbc.sql("SELECT count(*) FROM vocabulary WHERE uz_review_status = 'EXPERT_REVIEWED'")
            .query(Integer.class).single()).as("no expert review has happened yet").isZero();
        assertThat(jdbc.sql("SELECT count(*) FROM vocabulary WHERE hsk3_level = 1").query(Integer.class).single())
            .isGreaterThan(100);
    }

    @Test
    void everyExerciseSolutionPointsAtItsOwnPrompt() throws Exception {
        List<String[]> rows = jdbc.sql("SELECT type, prompt, solution FROM exercises")
            .query((rs, n) -> new String[] {rs.getString(1), rs.getString(2), rs.getString(3)}).list();
        assertThat(rows).hasSize(144);
        Set<String> types = new HashSet<>();
        for (String[] r : rows) {
            types.add(r[0]);
            JsonNode prompt = json.readTree(r[1]);
            JsonNode solution = json.readTree(r[2]);
            if (solution.has("optionId")) {
                Set<String> ids = new HashSet<>();
                prompt.get("options").forEach(o -> ids.add(o.get("id").asText()));
                assertThat(ids).contains(solution.get("optionId").asText());
            } else if (solution.has("pairs")) {
                assertThat(solution.get("pairs").size()).isEqualTo(prompt.get("left").size());
            } else {
                Set<String> tiles = new HashSet<>();
                prompt.get("tokens").forEach(t -> tiles.add(t.get("text").asText()));
                solution.get("sequences").forEach(seq -> seq.forEach(t -> assertThat(tiles).contains(t.asText())));
            }
        }
        assertThat(types).containsExactlyInAnyOrder("MULTIPLE_CHOICE", "MATCHING", "FILL_BLANK", "SENTENCE_ORDER",
            "LISTENING", "TRANSLATION", "PINYIN_RECOGNITION");
    }

    @Test
    void everyLessonHasPracticeAndAFinalAssessment() {
        assertThat(jdbc.sql("""
                SELECT count(*) FROM lessons l WHERE
                  NOT EXISTS (SELECT 1 FROM exercises e WHERE e.lesson_id = l.id AND e.part = 'ASSESSMENT')
                  OR NOT EXISTS (SELECT 1 FROM exercises e WHERE e.lesson_id = l.id AND e.part = 'PRACTICE')
                  OR NOT EXISTS (SELECT 1 FROM lesson_vocabulary v WHERE v.lesson_id = l.id)""")
            .query(Integer.class).single()).isZero();
    }
}
