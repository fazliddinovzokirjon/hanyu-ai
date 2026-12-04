package uz.hanyu.learning;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** API contract of the learning (lesson engine + progress) endpoints. */
public final class LearningDtos {

    private LearningDtos() {
    }

    // ---- content (public) ------------------------------------------------------------------

    public record CourseSummary(String code, String titleUz, int stageCount, int lessonCount) {
    }

    public record LevelDto(String code, String titleUz, String hskEquivalent) {
    }

    public record LessonSummary(String code, int position, String kind, String titleUz, String titleZh,
                                String titlePinyin, String summaryUz, int estimatedMinutes,
                                List<String> prerequisites, int practiceCount, int assessmentCount) {
    }

    public record StageWithLessons(String code, int position, String titleUz, String titleZh, String titlePinyin,
                                   String descriptionUz, LevelDto level, List<LessonSummary> lessons) {
    }

    public record CourseDetail(String code, String titleUz, List<StageWithLessons> stages) {
    }

    public record SentenceDto(UUID id, String hanzi, String pinyin, String translationUz,
                              String reviewStatus, String uzReviewStatus) {
    }

    public record WordDto(UUID id, String hanzi, String pinyin, String pinyinNumeric, List<Integer> tones,
                          String partOfSpeech, String meaningUz, String meaningEn, String usageNoteUz,
                          Integer hsk2Level, Integer hsk3Level, String audioUrl, String reviewStatus,
                          String uzReviewStatus, List<SentenceDto> examples) {
    }

    public record SectionDto(int position, String kind, String titleUz, JsonNode body,
                             List<WordDto> words, List<SentenceDto> sentences) {
    }

    /** Exercise as shown to the learner: the solution is never part of it. */
    public record ExerciseDto(UUID id, String part, int position, String type, String topic, JsonNode prompt) {
    }

    public record LessonRefDto(String code, String titleUz) {
    }

    public record LessonDetail(String code, String courseCode, String stageCode, int stagePosition, int position,
                               String kind, String titleUz, String titleZh, String titlePinyin, String summaryUz,
                               List<String> objectivesUz, int estimatedMinutes, int passPercent,
                               String uzReviewStatus, List<LessonRefDto> prerequisites, List<WordDto> vocabulary,
                               List<SectionDto> sections, List<ExerciseDto> practice, List<ExerciseDto> assessment,
                               List<SourceDto> sources) {
    }

    public record SourceDto(String code, String title, String url, String license) {
    }

    // ---- attempts (authenticated) ------------------------------------------------------------

    public record AnsweredExercise(UUID exerciseId, int attempts, boolean firstCorrect, boolean everCorrect,
                                   boolean skipped) {
    }

    public record AttemptState(UUID attemptId, String lessonCode, String status, int lastStep, int activeSeconds,
                               Instant startedAt, boolean resumed, List<AnsweredExercise> answers) {
    }

    public record PositionRequest(@NotNull @Min(0) @Max(500) Integer step,
                                  @Min(0) @Max(86_400) Integer activeSeconds) {
    }

    public record AnswerRequest(@NotNull UUID exerciseId, @NotNull JsonNode answer) {
    }

    public record AnswerResult(UUID exerciseId, boolean correct, boolean skipped, JsonNode solution,
                               String explanationUz) {
    }

    public record CompleteRequest(@NotNull @Min(0) @Max(86_400) Integer activeSeconds) {
    }

    public record ExerciseOutcome(UUID exerciseId, int position, String type, String topic, boolean correct,
                                  boolean skipped) {
    }

    public record AttemptResult(UUID attemptId, String lessonCode, String lessonTitleUz, int score, int maxScore,
                                int percent, boolean passed, int passPercent, int activeSeconds,
                                Instant startedAt, Instant completedAt, boolean firstCompletion,
                                List<ExerciseOutcome> exercises, List<String> weakTopics,
                                LessonRefDto nextLesson) {
    }

    // ---- progress (authenticated) ------------------------------------------------------------

    public record LessonProgressDto(String code, String status, Integer bestPercent, Integer lastPercent,
                                    int attempts, int activeSeconds, UUID openAttemptId, Instant lastActivityAt,
                                    List<String> missingPrerequisites) {
    }

    public record StageRefDto(String code, int position, String titleUz) {
    }

    public record CourseProgress(String courseCode, int completedLessons, int totalLessons, StageRefDto currentStage,
                                 LessonRefDto nextLesson, LessonRefDto reviewLesson,
                                 List<LessonProgressDto> lessons) {
    }

    public record TopicStat(String topic, int answers, int correct, int accuracyPercent, boolean weak) {
    }

    public record VocabularyStats(int practiced, int retained, int mastered, Integer retentionPercent) {
    }

    public record RecentAttempt(UUID attemptId, String lessonCode, String lessonTitleUz, int percent, boolean passed,
                                Instant completedAt) {
    }

    public record ProgressSummary(String courseCode, int completedLessons, int totalLessons,
                                  StageRefDto currentStage, LessonRefDto nextLesson, LessonRefDto reviewLesson,
                                  Integer averageScorePercent, Integer bestScorePercent, int completedAttempts,
                                  int totalAnswers, int correctAnswers, int incorrectAnswers,
                                  Integer accuracyPercent, int learningSeconds, List<TopicStat> topics,
                                  List<TopicStat> weakTopics, VocabularyStats vocabulary,
                                  List<RecentAttempt> recentAttempts) {
    }
}
