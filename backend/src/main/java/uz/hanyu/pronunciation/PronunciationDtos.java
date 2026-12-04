package uz.hanyu.pronunciation;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

public final class PronunciationDtos {

    private PronunciationDtos() {
    }

    // ---- chart (public) ----------------------------------------------------------------------

    public record ToneExample(int tone, String pinyin, String hanzi, String glossEn, Integer hsk3Level) {
    }

    public record Syllable(String syllable, String initial, String fin, List<ToneExample> tones) {
    }

    public record Chart(List<String> initials, List<String> finals, List<Syllable> syllables, int examples,
                        String source) {
    }

    public record PairWord(String hanzi, String pinyin, int tone1, int tone2, String glossEn, Integer hsk3Level) {
    }

    public record TonePairs(List<PairWord> words) {
    }

    // ---- drills (authenticated) --------------------------------------------------------------

    public record DrillOption(String id, String label) {
    }

    /** What the client sees: no answer, only the text to speak and the options. */
    public record DrillQuestion(String token, String type, String speak, List<DrillOption> options) {
    }

    public record DrillSet(String type, List<DrillQuestion> questions, Map<String, Integer> focus) {
    }

    public record AnswerRequest(@NotBlank @Size(max = 2000) String token, @NotBlank @Size(max = 24) String choice,
                                @Min(0) @Max(600_000) Integer responseMs) {
    }

    public record AnswerResult(boolean correct, String expected, String expectedLabel, String chosen, String hanzi,
                               String pinyin, String glossEn, String note) {
    }

    // ---- statistics --------------------------------------------------------------------------

    public record Accuracy(int answers, int correct, Integer percent) {
    }

    public record Milestone(boolean reached, Integer percent, int answers, int required, int targetPercent) {
    }

    public record ToneStats(Accuracy overall, Map<String, Accuracy> byType, Map<String, Accuracy> byTone,
                            Map<String, Map<String, Integer>> confusion, Map<String, Accuracy> byPair,
                            Milestone minimalPairs, List<String> weakTones, LocalDate today) {
    }
}
