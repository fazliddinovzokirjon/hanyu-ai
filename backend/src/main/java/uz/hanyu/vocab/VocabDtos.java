package uz.hanyu.vocab;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import uz.hanyu.learning.LearningDtos.SentenceDto;

/** API contract of the vocabulary + spaced repetition endpoints. */
public final class VocabDtos {

    private VocabDtos() {
    }

    // ---- dictionary (public) -----------------------------------------------------------------

    public record CategoryDto(String code, int position, String titleUz, int wordCount) {
    }

    public record LessonRef(String code, String titleUz) {
    }

    public record DictionaryWord(UUID id, String hanzi, String pinyin, List<Integer> tones, String partOfSpeech,
                                 String meaningUz, String meaningEn, String usageNoteUz, Integer hsk2Level,
                                 Integer hsk3Level, String category, String reviewStatus, String uzReviewStatus,
                                 List<SentenceDto> examples, List<LessonRef> lessons) {
    }

    public record SearchResult(int total, int offset, int limit, List<DictionaryWord> words) {
    }

    // ---- scheduling (authenticated) ----------------------------------------------------------

    /** Per-word scheduling state for the signed-in user. */
    public record WordProgress(UUID vocabularyId, String state, Instant dueAt, Instant lastReviewAt, int reps,
                               int lapses, double stability, double difficulty, double retrievability,
                               boolean flaggedDifficult, boolean difficult, LocalDate introducedOn) {
    }

    /** A card to study. {@code kind} = NEW for a word not seen before; previews are seconds per rating. */
    public record QueueCard(UUID vocabularyId, String kind, Instant dueAt, DictionaryWord word,
                            Map<String, Long> previews, boolean flaggedDifficult) {
    }

    public record QueueCounts(int learning, int review, int newCards, int newIntroducedToday, int newPerDay) {
    }

    public record Queue(String mode, LocalDate localDate, String timezone, Instant dayEndsAt, QueueCounts counts,
                        List<QueueCard> cards, Instant nextDueAt) {
    }

    public record StartSessionRequest(@NotNull @Pattern(regexp = "DAILY|DIFFICULT|EXTRA") String mode) {
    }

    public record SessionDto(UUID id, String mode, LocalDate localDate, Instant startedAt, Instant endedAt,
                             int newCount, int reviewCount, int againCount, int hardCount, int goodCount,
                             int easyCount, int activeSeconds) {
    }

    public record FinishSessionRequest(@NotNull @Min(0) @Max(86_400) Integer activeSeconds) {
    }

    public record ReviewRequest(@NotNull UUID clientReviewId, @NotNull UUID vocabularyId,
                                @NotNull @Pattern(regexp = "AGAIN|HARD|GOOD|EASY") String rating,
                                UUID sessionId, @Min(0) @Max(3_600_000) Integer durationMs) {
    }

    public record ReviewResult(UUID reviewId, UUID vocabularyId, String rating, String stateBefore, String state,
                               Instant dueAt, long intervalSeconds, double stability, double difficulty,
                               Double retrievability, int reps, int lapses, boolean wasNew, boolean replayed) {
    }

    public record DifficultRequest(@NotNull Boolean flagged) {
    }

    // ---- statistics ---------------------------------------------------------------------------

    public record Streak(int current, int longest, boolean activeToday, List<DayActivity> lastSevenDays) {
    }

    public record DayActivity(LocalDate date, boolean active, int reviews, int newWords) {
    }

    public record Retention(Integer percent, int passed, int total) {
    }

    public record ForecastDay(LocalDate date, int due) {
    }

    public record VocabStats(LocalDate localDate, String timezone, int totalWords, int notStarted, int learning,
                             int review, int mature, int difficult, int reviewsToday, int newToday, int newPerDay,
                             int dueNow, int dueToday, int dueTomorrow, Retention trueRetention7d,
                             Retention trueRetention30d, Integer predictedRetentionPercent, int totalReviews,
                             Map<String, Integer> ratingCounts, Integer averageSecondsPerReview,
                             int reviewSeconds, List<ForecastDay> forecast, List<DayActivity> history,
                             Streak streak) {
    }
}
