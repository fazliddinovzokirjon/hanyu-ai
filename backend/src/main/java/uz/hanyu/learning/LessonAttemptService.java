package uz.hanyu.learning;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import uz.hanyu.common.ApiException;
import uz.hanyu.common.ErrorCode;
import uz.hanyu.common.NotFoundException;
import uz.hanyu.learning.CourseQueryService.ExerciseDef;
import uz.hanyu.learning.CourseQueryService.LessonRef;
import uz.hanyu.learning.ExerciseGrader.Grade;
import uz.hanyu.learning.LearningDtos.AnswerResult;
import uz.hanyu.learning.LearningDtos.AnsweredExercise;
import uz.hanyu.learning.LearningDtos.AttemptResult;
import uz.hanyu.learning.LearningDtos.AttemptState;
import uz.hanyu.learning.LearningDtos.ExerciseOutcome;
import uz.hanyu.vocab.ActivityService;

/**
 * Lesson attempts: start or resume, save position, answer exercises (every answer is stored),
 * complete with a server-computed score. All state belongs to the authenticated user; an attempt of
 * another user is indistinguishable from a missing one (404).
 */
@Service
public class LessonAttemptService {

    private static final Logger log = LoggerFactory.getLogger(LessonAttemptService.class);
    /** Upper bound for the learning time credited to one attempt. */
    static final int MAX_ACTIVE_SECONDS = 4 * 60 * 60;

    private final JdbcClient jdbc;
    private final CourseQueryService content;
    private final ProgressService progress;
    private final ExerciseGrader grader;
    private final ObjectMapper json;
    private final ActivityService activity;

    public LessonAttemptService(JdbcClient jdbc, CourseQueryService content, ProgressService progress,
                                ExerciseGrader grader, ObjectMapper json, ActivityService activity) {
        this.activity = activity;
        this.jdbc = jdbc;
        this.content = content;
        this.progress = progress;
        this.grader = grader;
        this.json = json;
    }

    private record Attempt(UUID id, UUID lessonId, String status, int lastStep, int activeSeconds, Instant startedAt,
                           long elapsedSeconds) {
    }

    // ---- start / resume ----------------------------------------------------------------------

    @Transactional
    public AttemptState start(UUID userId, String lessonCode) {
        LessonRef lesson = content.lessonRef(lessonCode);
        List<String> missing = progress.missingPrerequisites(userId, lesson.id());
        if (!missing.isEmpty()) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.LESSON_LOCKED,
                "Complete these lessons first: " + String.join(", ", missing));
        }
        UUID created = jdbc.sql("""
                INSERT INTO lesson_attempts (user_id, lesson_id) VALUES (:user, :lesson)
                ON CONFLICT (user_id, lesson_id) WHERE status = 'IN_PROGRESS' DO NOTHING
                RETURNING id""")
            .param("user", userId).param("lesson", lesson.id())
            .query(UUID.class).optional().orElse(null);
        boolean resumed = created == null;
        Attempt attempt = resumed
            ? jdbc.sql(SELECT_ATTEMPT + " WHERE user_id = :user AND lesson_id = :lesson AND status = 'IN_PROGRESS'")
                .param("user", userId).param("lesson", lesson.id()).query(this::attempt).single()
            : find(userId, created, false);
        jdbc.sql("""
                INSERT INTO lesson_progress (user_id, lesson_id, status) VALUES (:user, :lesson, 'IN_PROGRESS')
                ON CONFLICT (user_id, lesson_id) DO UPDATE SET last_activity_at = now()""")
            .param("user", userId).param("lesson", lesson.id()).update();
        if (!resumed) log.info("Lesson attempt {} started: user={} lesson={}", attempt.id(), userId, lesson.code());
        return state(attempt, lesson.code(), resumed);
    }

    @Transactional(readOnly = true)
    public AttemptState get(UUID userId, UUID attemptId) {
        Attempt attempt = find(userId, attemptId, false);
        return state(attempt, content.lessonRef(attempt.lessonId()).code(), true);
    }

    private AttemptState state(Attempt a, String lessonCode, boolean resumed) {
        List<AnsweredExercise> answers = jdbc.sql("""
                SELECT exercise_id, count(*) AS attempts,
                       (array_agg(correct ORDER BY created_at))[1] AS first_correct,
                       bool_or(correct) AS ever_correct,
                       bool_or(coalesce((answer ->> 'skipped')::boolean, false)) AS skipped
                FROM exercise_attempts WHERE lesson_attempt_id = :id GROUP BY exercise_id""")
            .param("id", a.id())
            .query((rs, n) -> new AnsweredExercise(rs.getObject("exercise_id", UUID.class), rs.getInt("attempts"),
                rs.getBoolean("first_correct"), rs.getBoolean("ever_correct"), rs.getBoolean("skipped")))
            .list();
        return new AttemptState(a.id(), lessonCode, a.status(), a.lastStep(), a.activeSeconds(), a.startedAt(),
            resumed, answers);
    }

    // ---- position ----------------------------------------------------------------------------

    @Transactional
    public void savePosition(UUID userId, UUID attemptId, int step, Integer activeSeconds) {
        Attempt a = requireOpen(find(userId, attemptId, true));
        LessonRef lesson = content.lessonRef(a.lessonId());
        if (step > lesson.stepCount() + 1) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, "step out of range");
        }
        int active = activeSeconds == null ? a.activeSeconds() : clampActive(activeSeconds, a);
        jdbc.sql("""
                UPDATE lesson_attempts SET last_step = :step, active_seconds = greatest(active_seconds, :active),
                       updated_at = now() WHERE id = :id""")
            .param("step", step).param("active", active).param("id", a.id()).update();
        touchProgress(userId, a.lessonId());
    }

    // ---- answers -----------------------------------------------------------------------------

    @Transactional
    public AnswerResult answer(UUID userId, UUID attemptId, UUID exerciseId, JsonNode answer) {
        Attempt a = requireOpen(find(userId, attemptId, true));
        ExerciseDef ex = content.exercises(a.lessonId()).stream().filter(e -> e.id().equals(exerciseId)).findFirst()
            .orElseThrow(() -> new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.INVALID_ANSWER,
                "Exercise does not belong to this lesson"));
        if ("ASSESSMENT".equals(ex.part())) {
            boolean answered = jdbc.sql("""
                    SELECT EXISTS (SELECT 1 FROM exercise_attempts WHERE lesson_attempt_id = :a AND exercise_id = :e)""")
                .param("a", a.id()).param("e", ex.id()).query(Boolean.class).single();
            if (answered) {
                throw new ApiException(HttpStatus.CONFLICT, ErrorCode.ALREADY_ANSWERED,
                    "Assessment questions can be answered once per attempt");
            }
        }
        Grade grade = grader.grade(ex.type(), ex.prompt(), ex.solution(), answer);
        jdbc.sql("""
                INSERT INTO exercise_attempts (user_id, lesson_attempt_id, exercise_id, answer, correct)
                VALUES (:user, :attempt, :exercise, CAST(:answer AS jsonb), :correct)""")
            .param("user", userId).param("attempt", a.id()).param("exercise", ex.id())
            .param("answer", write(answer)).param("correct", grade.correct()).update();
        if (!grade.skipped()) {
            for (UUID vocabularyId : content.exerciseVocabulary(ex.id())) {
                jdbc.sql("""
                        INSERT INTO user_vocabulary (user_id, vocabulary_id, correct_count, incorrect_count, last_correct)
                        VALUES (:user, :vocab, :c, :i, :correct)
                        ON CONFLICT (user_id, vocabulary_id) DO UPDATE SET
                            correct_count = user_vocabulary.correct_count + EXCLUDED.correct_count,
                            incorrect_count = user_vocabulary.incorrect_count + EXCLUDED.incorrect_count,
                            last_correct = EXCLUDED.last_correct,
                            last_practiced_at = now()""")
                    .param("user", userId).param("vocab", vocabularyId)
                    .param("c", grade.correct() ? 1 : 0).param("i", grade.correct() ? 0 : 1)
                    .param("correct", grade.correct()).update();
            }
        }
        jdbc.sql("UPDATE lesson_attempts SET updated_at = now() WHERE id = :id").param("id", a.id()).update();
        touchProgress(userId, a.lessonId());
        activity.record(userId, ActivityService.Kind.EXERCISE_ANSWER, 0);
        return new AnswerResult(ex.id(), grade.correct(), grade.skipped(), ex.solution(), ex.explanationUz());
    }

    // ---- completion --------------------------------------------------------------------------

    @Transactional
    public AttemptResult complete(UUID userId, UUID attemptId, int activeSeconds) {
        Attempt a = requireOpen(find(userId, attemptId, true));
        LessonRef lesson = content.lessonRef(a.lessonId());
        List<ExerciseDef> assessment = content.exercises(a.lessonId()).stream()
            .filter(e -> "ASSESSMENT".equals(e.part())).toList();
        Map<UUID, FirstAnswer> first = firstAnswers(a.id());
        List<Integer> missing = assessment.stream().filter(e -> !first.containsKey(e.id()))
            .map(ExerciseDef::position).toList();
        if (!missing.isEmpty()) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.ASSESSMENT_INCOMPLETE,
                "Unanswered assessment questions: " + missing);
        }
        int score = 0;
        int max = 0;
        for (ExerciseDef e : assessment) {
            FirstAnswer f = first.get(e.id());
            if (f.skipped()) continue;
            max += e.points();
            if (f.correct()) score += e.points();
        }
        int percent = max == 0 ? 0 : (int) Math.round(100.0 * score / max);
        boolean passed = max > 0 && percent >= lesson.passPercent();
        int active = clampActive(activeSeconds, a);

        jdbc.sql("""
                UPDATE lesson_attempts SET status = 'COMPLETED', score = :score, max_score = :max, percent = :percent,
                       passed = :passed, active_seconds = greatest(active_seconds, :active),
                       completed_at = now(), updated_at = now()
                WHERE id = :id""")
            .param("score", score).param("max", max).param("percent", percent).param("passed", passed)
            .param("active", active).param("id", a.id()).update();
        int creditedSeconds = Math.max(a.activeSeconds(), active);
        boolean alreadyCompleted = jdbc.sql("""
                SELECT coalesce((SELECT status = 'COMPLETED' FROM lesson_progress WHERE user_id = :u AND lesson_id = :l), false)""")
            .param("u", userId).param("l", a.lessonId()).query(Boolean.class).single();
        jdbc.sql("""
                INSERT INTO lesson_progress (user_id, lesson_id, status, best_percent, last_percent, attempts_count,
                                             completions_count, total_active_seconds, first_completed_at)
                VALUES (:u, :l, CASE WHEN :passed THEN 'COMPLETED' ELSE 'IN_PROGRESS' END, :p, :p, 1,
                        CASE WHEN :passed THEN 1 ELSE 0 END, :sec, CASE WHEN :passed THEN now() END)
                ON CONFLICT (user_id, lesson_id) DO UPDATE SET
                    status = CASE WHEN :passed OR lesson_progress.status = 'COMPLETED' THEN 'COMPLETED' ELSE 'IN_PROGRESS' END,
                    best_percent = greatest(coalesce(lesson_progress.best_percent, 0), :p),
                    last_percent = :p,
                    attempts_count = lesson_progress.attempts_count + 1,
                    completions_count = lesson_progress.completions_count + CASE WHEN :passed THEN 1 ELSE 0 END,
                    total_active_seconds = lesson_progress.total_active_seconds + :sec,
                    first_completed_at = coalesce(lesson_progress.first_completed_at, CASE WHEN :passed THEN now() END),
                    last_activity_at = now()""")
            .param("u", userId).param("l", a.lessonId()).param("passed", passed).param("p", percent)
            .param("sec", creditedSeconds).update();
        activity.record(userId, ActivityService.Kind.LESSON_COMPLETED, creditedSeconds);
        log.info("Lesson attempt {} completed: user={} lesson={} score={}/{} passed={}", a.id(), userId,
            lesson.code(), score, max, passed);
        return result(userId, a.id(), passed && !alreadyCompleted);
    }

    @Transactional(readOnly = true)
    public AttemptResult result(UUID userId, UUID attemptId) {
        return result(userId, attemptId, false);
    }

    private AttemptResult result(UUID userId, UUID attemptId, boolean firstCompletion) {
        record Row(UUID lessonId, String status, Integer score, Integer max, Integer percent, Boolean passed,
                   int active, Instant started, Instant completed) {
        }
        Row r = jdbc.sql("""
                SELECT lesson_id, status, score, max_score, percent, passed, active_seconds, started_at, completed_at
                FROM lesson_attempts WHERE id = :id AND user_id = :user""")
            .param("id", attemptId).param("user", userId)
            .query((rs, n) -> new Row(rs.getObject("lesson_id", UUID.class), rs.getString("status"),
                (Integer) rs.getObject("score", Integer.class), (Integer) rs.getObject("max_score", Integer.class),
                (Integer) rs.getObject("percent", Integer.class), (Boolean) rs.getObject("passed", Boolean.class),
                rs.getInt("active_seconds"), instant(rs.getTimestamp("started_at")),
                instant(rs.getTimestamp("completed_at"))))
            .optional()
            .orElseThrow(() -> new NotFoundException("Attempt not found"));
        if (!"COMPLETED".equals(r.status())) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.ATTEMPT_NOT_COMPLETED, "Attempt is not completed");
        }
        LessonRef lesson = content.lessonRef(r.lessonId());
        Map<UUID, FirstAnswer> first = firstAnswers(attemptId);
        List<ExerciseOutcome> outcomes = new ArrayList<>();
        Set<String> weak = new LinkedHashSet<>();
        for (ExerciseDef e : content.exercises(r.lessonId())) {
            if (!"ASSESSMENT".equals(e.part())) continue;
            FirstAnswer f = first.get(e.id());
            boolean correct = f != null && f.correct();
            boolean skipped = f != null && f.skipped();
            outcomes.add(new ExerciseOutcome(e.id(), e.position(), e.type(), e.topic(), correct, skipped));
            if (!correct && !skipped) weak.add(e.topic());
        }
        return new AttemptResult(attemptId, lesson.code(), lesson.titleUz(), r.score(), r.max(), r.percent(),
            r.passed(), lesson.passPercent(), r.active(), r.started(), r.completed(), firstCompletion, outcomes,
            List.copyOf(weak), progress.nextLesson(userId));
    }

    // ---- helpers -----------------------------------------------------------------------------

    private record FirstAnswer(boolean correct, boolean skipped) {
    }

    /** Only the first answer to each exercise counts towards the score. */
    private Map<UUID, FirstAnswer> firstAnswers(UUID attemptId) {
        record Row(UUID exerciseId, FirstAnswer answer) {
        }
        return jdbc.sql("""
                SELECT DISTINCT ON (exercise_id) exercise_id, correct,
                       coalesce((answer ->> 'skipped')::boolean, false) AS skipped
                FROM exercise_attempts WHERE lesson_attempt_id = :id
                ORDER BY exercise_id, created_at, id""")
            .param("id", attemptId)
            .query((rs, n) -> new Row(rs.getObject("exercise_id", UUID.class),
                new FirstAnswer(rs.getBoolean("correct"), rs.getBoolean("skipped"))))
            .list().stream().collect(Collectors.toMap(Row::exerciseId, Row::answer));
    }

    private static final String SELECT_ATTEMPT = """
            SELECT id, lesson_id, status, last_step, active_seconds, started_at,
                   extract(epoch FROM now() - started_at)::bigint AS elapsed
            FROM lesson_attempts""";

    private Attempt find(UUID userId, UUID attemptId, boolean forUpdate) {
        return jdbc.sql(SELECT_ATTEMPT + " WHERE id = :id AND user_id = :user" + (forUpdate ? " FOR UPDATE" : ""))
            .param("id", attemptId).param("user", userId)
            .query(this::attempt).optional()
            .orElseThrow(() -> new NotFoundException("Attempt not found"));
    }

    private Attempt attempt(java.sql.ResultSet rs, int n) throws java.sql.SQLException {
        return new Attempt(rs.getObject("id", UUID.class), rs.getObject("lesson_id", UUID.class), rs.getString("status"),
            rs.getInt("last_step"), rs.getInt("active_seconds"), instant(rs.getTimestamp("started_at")),
            rs.getLong("elapsed"));
    }

    private static Attempt requireOpen(Attempt a) {
        if (!"IN_PROGRESS".equals(a.status())) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.ATTEMPT_CLOSED, "Attempt is already completed");
        }
        return a;
    }

    /** Client-reported active time can never exceed the wall-clock time since the attempt started. */
    private static int clampActive(int reported, Attempt a) {
        long ceiling = Math.min(MAX_ACTIVE_SECONDS, Math.max(0, a.elapsedSeconds() + 5));
        return (int) Math.max(0, Math.min(reported, ceiling));
    }

    private void touchProgress(UUID userId, UUID lessonId) {
        jdbc.sql("UPDATE lesson_progress SET last_activity_at = now() WHERE user_id = :u AND lesson_id = :l")
            .param("u", userId).param("l", lessonId).update();
    }

    private String write(JsonNode node) {
        try {
            return json.writeValueAsString(node);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    private static Instant instant(Timestamp ts) {
        return ts == null ? null : ts.toInstant();
    }
}
