package uz.hanyu.learning;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import uz.hanyu.common.ApiException;
import uz.hanyu.common.ErrorCode;

/**
 * Grades a learner's answer against the stored solution. The answer shape follows the solution:
 * <ul>
 *   <li>{@code {"optionId": "b"}} — choice exercises (multiple choice, pinyin, listening, fill-blank,
 *       Chinese→Uzbek translation)</li>
 *   <li>{@code {"pairs": {"l1": "r3", …}}} — matching (every left item exactly once)</li>
 *   <li>{@code {"tokenIds": ["t2", "t1", …]}} — word order and Uzbek→Chinese translation tiles; compared by
 *       tile text, so equal tiles are interchangeable and every accepted order counts</li>
 *   <li>{@code {"skipped": true}} — listening only, when the device has no Chinese voice; excluded from
 *       the score</li>
 * </ul>
 * Malformed answers (unknown ids, duplicates, wrong shape) are rejected rather than graded as wrong.
 */
@Component
public class ExerciseGrader {

    public record Grade(boolean correct, boolean skipped) {
    }

    public Grade grade(String type, JsonNode prompt, JsonNode solution, JsonNode answer) {
        if (answer == null || !answer.isObject()) throw invalid("Answer must be an object");
        if (answer.path("skipped").asBoolean(false)) {
            if (!"LISTENING".equals(type)) throw invalid("Only listening exercises can be skipped");
            return new Grade(false, true);
        }
        if (solution.has("optionId")) return choice(prompt, solution, answer);
        if (solution.has("pairs")) return matching(prompt, solution, answer);
        if (solution.has("sequences")) return tiles(prompt, solution, answer);
        throw new IllegalStateException("Unknown solution shape for " + type);
    }

    private Grade choice(JsonNode prompt, JsonNode solution, JsonNode answer) {
        JsonNode id = answer.get("optionId");
        if (id == null || !id.isTextual()) throw invalid("optionId required");
        Set<String> ids = ids(prompt.path("options"));
        if (!ids.contains(id.asText())) throw invalid("Unknown option");
        return new Grade(id.asText().equals(solution.get("optionId").asText()), false);
    }

    private Grade matching(JsonNode prompt, JsonNode solution, JsonNode answer) {
        JsonNode pairs = answer.get("pairs");
        if (pairs == null || !pairs.isObject()) throw invalid("pairs required");
        Set<String> left = ids(prompt.path("left"));
        Set<String> right = ids(prompt.path("right"));
        Set<String> seenRight = new HashSet<>();
        Set<String> seenLeft = new HashSet<>();
        boolean correct = true;
        for (Iterator<Map.Entry<String, JsonNode>> it = pairs.fields(); it.hasNext(); ) {
            Map.Entry<String, JsonNode> e = it.next();
            String r = e.getValue().asText(null);
            if (!left.contains(e.getKey()) || r == null || !right.contains(r) || !seenRight.add(r)) {
                throw invalid("Invalid pair");
            }
            seenLeft.add(e.getKey());
            if (!r.equals(solution.path("pairs").path(e.getKey()).asText())) correct = false;
        }
        if (!seenLeft.equals(left)) throw invalid("Every item must be matched");
        return new Grade(correct, false);
    }

    private Grade tiles(JsonNode prompt, JsonNode solution, JsonNode answer) {
        JsonNode tokenIds = answer.get("tokenIds");
        if (tokenIds == null || !tokenIds.isArray() || tokenIds.isEmpty()) throw invalid("tokenIds required");
        Map<String, String> textById = new java.util.HashMap<>();
        for (JsonNode t : prompt.path("tokens")) textById.put(t.path("id").asText(), t.path("text").asText());
        Set<String> used = new HashSet<>();
        List<String> texts = new ArrayList<>();
        for (JsonNode id : tokenIds) {
            String key = id.asText(null);
            if (key == null || !textById.containsKey(key) || !used.add(key)) throw invalid("Invalid tile");
            texts.add(textById.get(key));
        }
        for (JsonNode seq : solution.path("sequences")) {
            List<String> expected = new ArrayList<>();
            seq.forEach(n -> expected.add(n.asText()));
            if (expected.equals(texts)) return new Grade(true, false);
        }
        return new Grade(false, false);
    }

    private static Set<String> ids(JsonNode items) {
        Set<String> out = new HashSet<>();
        items.forEach(n -> out.add(n.path("id").asText()));
        return out;
    }

    private static ApiException invalid(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.INVALID_ANSWER, message);
    }
}
