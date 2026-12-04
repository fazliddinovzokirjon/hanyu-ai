package uz.hanyu.learning;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import uz.hanyu.common.ApiException;

class ExerciseGraderTest {

    private final ObjectMapper json = new ObjectMapper();
    private final ExerciseGrader grader = new ExerciseGrader();

    private JsonNode j(String s) throws Exception {
        return json.readTree(s.replace('\'', '"'));
    }

    // ---- choice ----

    private static final String OPTIONS = "{'options':[{'id':'a','text':'x'},{'id':'b','text':'y'}]}";

    @Test
    void choiceCorrectAndIncorrect() throws Exception {
        assertThat(grader.grade("MULTIPLE_CHOICE", j(OPTIONS), j("{'optionId':'b'}"), j("{'optionId':'b'}")).correct()).isTrue();
        assertThat(grader.grade("MULTIPLE_CHOICE", j(OPTIONS), j("{'optionId':'b'}"), j("{'optionId':'a'}")).correct()).isFalse();
    }

    @Test
    void choiceRejectsUnknownOrMissingOption() {
        assertThatThrownBy(() -> grader.grade("MULTIPLE_CHOICE", j(OPTIONS), j("{'optionId':'b'}"), j("{'optionId':'z'}")))
            .isInstanceOf(ApiException.class).hasMessageContaining("Unknown option");
        assertThatThrownBy(() -> grader.grade("MULTIPLE_CHOICE", j(OPTIONS), j("{'optionId':'b'}"), j("{}")))
            .isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> grader.grade("MULTIPLE_CHOICE", j(OPTIONS), j("{'optionId':'b'}"), j("[1]")))
            .isInstanceOf(ApiException.class);
    }

    @Test
    void onlyListeningMayBeSkipped() throws Exception {
        ExerciseGrader.Grade g = grader.grade("LISTENING", j(OPTIONS), j("{'optionId':'a'}"), j("{'skipped':true}"));
        assertThat(g.skipped()).isTrue();
        assertThat(g.correct()).isFalse();
        assertThatThrownBy(() -> grader.grade("MULTIPLE_CHOICE", j(OPTIONS), j("{'optionId':'a'}"), j("{'skipped':true}")))
            .isInstanceOf(ApiException.class);
    }

    // ---- matching ----

    private static final String MATCH = "{'left':[{'id':'l1'},{'id':'l2'},{'id':'l3'}],'right':[{'id':'r1'},{'id':'r2'},{'id':'r3'}]}";
    private static final String MATCH_SOLUTION = "{'pairs':{'l1':'r2','l2':'r3','l3':'r1'}}";

    @Test
    void matchingRequiresEveryPairCorrect() throws Exception {
        assertThat(grader.grade("MATCHING", j(MATCH), j(MATCH_SOLUTION), j("{'pairs':{'l1':'r2','l2':'r3','l3':'r1'}}")).correct()).isTrue();
        assertThat(grader.grade("MATCHING", j(MATCH), j(MATCH_SOLUTION), j("{'pairs':{'l1':'r3','l2':'r2','l3':'r1'}}")).correct()).isFalse();
    }

    @Test
    void matchingRejectsIncompleteOrDuplicatePairs() {
        assertThatThrownBy(() -> grader.grade("MATCHING", j(MATCH), j(MATCH_SOLUTION), j("{'pairs':{'l1':'r2','l2':'r3'}}")))
            .isInstanceOf(ApiException.class).hasMessageContaining("Every item");
        assertThatThrownBy(() -> grader.grade("MATCHING", j(MATCH), j(MATCH_SOLUTION), j("{'pairs':{'l1':'r2','l2':'r2','l3':'r1'}}")))
            .isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> grader.grade("MATCHING", j(MATCH), j(MATCH_SOLUTION), j("{'pairs':{'l1':'r9','l2':'r3','l3':'r1'}}")))
            .isInstanceOf(ApiException.class);
    }

    // ---- tiles ----

    private static final String TILES = "{'tokens':[{'id':'t1','text':'是'},{'id':'t2','text':'我'},{'id':'t3','text':'学生'},{'id':'t4','text':'是'},{'id':'t5','text':'不'}]}";
    private static final String TILE_SOLUTION = "{'sequences':[['我','是','学生'],['学生','我','是']]}";

    @Test
    void tilesCompareByTextAndAcceptAlternatives() throws Exception {
        assertThat(grader.grade("SENTENCE_ORDER", j(TILES), j(TILE_SOLUTION), j("{'tokenIds':['t2','t1','t3']}")).correct()).isTrue();
        assertThat(grader.grade("SENTENCE_ORDER", j(TILES), j(TILE_SOLUTION), j("{'tokenIds':['t2','t4','t3']}")).correct())
            .as("identical tiles are interchangeable").isTrue();
        assertThat(grader.grade("SENTENCE_ORDER", j(TILES), j(TILE_SOLUTION), j("{'tokenIds':['t3','t2','t1']}")).correct())
            .as("second accepted order").isTrue();
        assertThat(grader.grade("TRANSLATION", j(TILES), j(TILE_SOLUTION), j("{'tokenIds':['t2','t5','t1','t3']}")).correct()).isFalse();
        assertThat(grader.grade("TRANSLATION", j(TILES), j(TILE_SOLUTION), j("{'tokenIds':['t2','t1']}")).correct()).isFalse();
    }

    @Test
    void tilesRejectReuseAndUnknownIds() {
        assertThatThrownBy(() -> grader.grade("SENTENCE_ORDER", j(TILES), j(TILE_SOLUTION), j("{'tokenIds':['t2','t2','t3']}")))
            .isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> grader.grade("SENTENCE_ORDER", j(TILES), j(TILE_SOLUTION), j("{'tokenIds':['t9']}")))
            .isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> grader.grade("SENTENCE_ORDER", j(TILES), j(TILE_SOLUTION), j("{'tokenIds':[]}")))
            .isInstanceOf(ApiException.class);
    }
}
