package uz.hanyu.learning;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;

/**
 * Test helper that plays lessons through the HTTP API. It reads the stored solutions straight from
 * the database (the API never exposes them) to build correct or deliberately wrong answers.
 */
final class LessonPlayer {

    record Exercise(UUID id, String part, int position, String type, JsonNode prompt, JsonNode solution) {
    }

    private final MockMvc mvc;
    private final ObjectMapper json;
    private final JdbcClient jdbc;

    LessonPlayer(MockMvc mvc, ObjectMapper json, JdbcClient jdbc) {
        this.mvc = mvc;
        this.json = json;
        this.jdbc = jdbc;
    }

    List<Exercise> exercises(String lessonCode, String part) {
        return jdbc.sql("""
                SELECT e.id, e.part, e.position, e.type, e.prompt, e.solution FROM exercises e
                JOIN lessons l ON l.id = e.lesson_id WHERE l.code = :code AND e.part = :part ORDER BY e.position""")
            .param("code", lessonCode).param("part", part)
            .query((rs, n) -> new Exercise(rs.getObject("id", UUID.class), rs.getString("part"), rs.getInt("position"),
                rs.getString("type"), read(rs.getString("prompt")), read(rs.getString("solution"))))
            .list();
    }

    JsonNode correctAnswer(Exercise e) {
        ObjectNode out = json.createObjectNode();
        if (e.solution().has("optionId")) {
            out.put("optionId", e.solution().get("optionId").asText());
        } else if (e.solution().has("pairs")) {
            out.set("pairs", e.solution().get("pairs"));
        } else {
            List<String> texts = new ArrayList<>();
            e.solution().get("sequences").get(0).forEach(n -> texts.add(n.asText()));
            Set<String> used = new HashSet<>();
            var ids = out.putArray("tokenIds");
            for (String text : texts) {
                for (JsonNode t : e.prompt().get("tokens")) {
                    String id = t.get("id").asText();
                    if (t.get("text").asText().equals(text) && used.add(id)) {
                        ids.add(id);
                        break;
                    }
                }
            }
        }
        return out;
    }

    JsonNode wrongAnswer(Exercise e) {
        ObjectNode out = json.createObjectNode();
        if (e.solution().has("optionId")) {
            String correct = e.solution().get("optionId").asText();
            for (JsonNode o : e.prompt().get("options")) {
                if (!o.get("id").asText().equals(correct)) {
                    out.put("optionId", o.get("id").asText());
                    break;
                }
            }
        } else if (e.solution().has("pairs")) {
            // Rotate the right-hand side by one: every pair is wrong.
            List<String> lefts = new ArrayList<>();
            List<String> rights = new ArrayList<>();
            for (Iterator<Map.Entry<String, JsonNode>> it = e.solution().get("pairs").fields(); it.hasNext(); ) {
                Map.Entry<String, JsonNode> p = it.next();
                lefts.add(p.getKey());
                rights.add(p.getValue().asText());
            }
            Collections.rotate(rights, 1);
            ObjectNode pairs = out.putObject("pairs");
            for (int i = 0; i < lefts.size(); i++) pairs.put(lefts.get(i), rights.get(i));
        } else {
            JsonNode correct = correctAnswer(e).get("tokenIds");
            var ids = out.putArray("tokenIds");
            ids.add(correct.get(correct.size() - 1));
            for (int i = 0; i < correct.size() - 1; i++) ids.add(correct.get(i));
        }
        return out;
    }

    MockHttpServletResponse answer(String bearer, String attemptId, UUID exerciseId, JsonNode answer) throws Exception {
        ObjectNode body = json.createObjectNode();
        body.put("exerciseId", exerciseId.toString());
        body.set("answer", answer);
        return mvc.perform(post("/api/v1/lesson-attempts/" + attemptId + "/answers").header("Authorization", bearer)
            .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body))).andReturn().getResponse();
    }

    MockHttpServletResponse start(String bearer, String lesson) throws Exception {
        return mvc.perform(post("/api/v1/lessons/" + lesson + "/attempts").header("Authorization", bearer))
            .andReturn().getResponse();
    }

    MockHttpServletResponse complete(String bearer, String attemptId, int seconds) throws Exception {
        return mvc.perform(post("/api/v1/lesson-attempts/" + attemptId + "/complete").header("Authorization", bearer)
            .contentType(MediaType.APPLICATION_JSON).content("{\"activeSeconds\":" + seconds + "}"))
            .andReturn().getResponse();
    }

    /** Plays a whole lesson; {@code wrong} assessment positions are answered incorrectly. */
    JsonNode pass(String bearer, String lesson, Set<Integer> wrong) throws Exception {
        String attempt = read(start(bearer, lesson).getContentAsString(java.nio.charset.StandardCharsets.UTF_8)).get("attemptId").asText();
        for (Exercise e : exercises(lesson, "ASSESSMENT")) {
            JsonNode a = wrong.contains(e.position()) ? wrongAnswer(e) : correctAnswer(e);
            MockHttpServletResponse r = answer(bearer, attempt, e.id(), a);
            if (r.getStatus() != 200) throw new AssertionError(r.getStatus() + " " + r.getContentAsString(java.nio.charset.StandardCharsets.UTF_8));
        }
        MockHttpServletResponse done = complete(bearer, attempt, 60);
        if (done.getStatus() != 200) throw new AssertionError(done.getStatus() + " " + done.getContentAsString(java.nio.charset.StandardCharsets.UTF_8));
        return read(done.getContentAsString(java.nio.charset.StandardCharsets.UTF_8));
    }

    JsonNode read(String s) {
        try {
            return json.readTree(s);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }
}
