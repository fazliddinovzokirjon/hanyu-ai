package uz.hanyu.learning;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import uz.hanyu.common.NotFoundException;
import uz.hanyu.learning.LearningDtos.CourseProgress;
import uz.hanyu.learning.LearningDtos.LessonProgressDto;
import uz.hanyu.learning.LearningDtos.LessonRefDto;
import uz.hanyu.learning.LearningDtos.ProgressSummary;
import uz.hanyu.learning.LearningDtos.RecentAttempt;
import uz.hanyu.learning.LearningDtos.StageRefDto;
import uz.hanyu.learning.LearningDtos.TopicStat;
import uz.hanyu.learning.LearningDtos.VocabularyStats;

/**
 * Per-user progress computed from the stored attempts — nothing here is estimated or invented:
 * an empty account shows zeros and "no data yet".
 */
@Service
@Transactional(readOnly = true)
public class ProgressService {

    /** Lessons whose best score is below this are suggested for review. */
    static final int REVIEW_BELOW_PERCENT = 80;
    /** A topic counts as weak when accuracy is below this with at least {@link #WEAK_MIN_ANSWERS} answers. */
    static final int WEAK_BELOW_PERCENT = 70;
    static final int WEAK_MIN_ANSWERS = 3;
    static final String DEFAULT_COURSE = "zh-practical";

    private final JdbcClient jdbc;

    public ProgressService(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** Codes of prerequisite lessons the user has not completed yet. */
    public List<String> missingPrerequisites(UUID userId, UUID lessonId) {
        return jdbc.sql("""
                SELECT p.code FROM lesson_prerequisites lp JOIN lessons p ON p.id = lp.prerequisite_id
                WHERE lp.lesson_id = :lesson AND NOT EXISTS (
                    SELECT 1 FROM lesson_progress pr
                    WHERE pr.user_id = :user AND pr.lesson_id = p.id AND pr.status = 'COMPLETED')
                ORDER BY p.position""")
            .param("lesson", lessonId).param("user", userId)
            .query(String.class).list();
    }

    // ---- per-lesson states -------------------------------------------------------------------

    private record LessonRow(UUID id, String code, String titleUz, String stageCode, int stagePosition,
                             String stageTitleUz, String progressStatus, Integer best, Integer last, int attempts,
                             int seconds, Instant lastActivity, UUID openAttempt) {
    }

    private record Computed(List<LessonRow> rows, List<LessonProgressDto> lessons, LessonRow next, LessonRow review,
                            StageRefDto currentStage, int completed) {
    }

    private Computed compute(UUID userId, String courseCode) {
        Boolean exists = jdbc.sql("SELECT EXISTS (SELECT 1 FROM courses WHERE code = :c)").param("c", courseCode)
            .query(Boolean.class).single();
        if (!exists) throw new NotFoundException("Course not found: " + courseCode);
        List<LessonRow> rows = jdbc.sql("""
                SELECT l.id, l.code, l.title_uz, s.code AS stage_code, s.position AS stage_position,
                       s.title_uz AS stage_title, pr.status, pr.best_percent, pr.last_percent,
                       coalesce(pr.attempts_count, 0) AS attempts,
                       coalesce((SELECT sum(a.active_seconds) FROM lesson_attempts a
                                 WHERE a.user_id = :user AND a.lesson_id = l.id), 0) AS seconds,
                       pr.last_activity_at,
                       (SELECT a.id FROM lesson_attempts a
                        WHERE a.user_id = :user AND a.lesson_id = l.id AND a.status = 'IN_PROGRESS') AS open_attempt
                FROM lessons l
                JOIN learning_stages s ON s.id = l.stage_id
                JOIN courses c ON c.id = s.course_id
                LEFT JOIN lesson_progress pr ON pr.lesson_id = l.id AND pr.user_id = :user
                WHERE c.code = :course AND l.published
                ORDER BY s.position, l.position""")
            .param("user", userId).param("course", courseCode)
            .query((rs, n) -> new LessonRow(rs.getObject("id", UUID.class), rs.getString("code"), rs.getString("title_uz"),
                rs.getString("stage_code"), rs.getInt("stage_position"), rs.getString("stage_title"),
                rs.getString("status"), (Integer) rs.getObject("best_percent", Integer.class),
                (Integer) rs.getObject("last_percent", Integer.class), rs.getInt("attempts"), rs.getInt("seconds"),
                instant(rs.getTimestamp("last_activity_at")), rs.getObject("open_attempt", UUID.class)))
            .list();

        Map<UUID, List<UUID>> prereqs = new HashMap<>();
        Map<UUID, String> codeById = new HashMap<>();
        rows.forEach(r -> codeById.put(r.id(), r.code()));
        jdbc.sql("SELECT lesson_id, prerequisite_id FROM lesson_prerequisites")
            .query((rs, n) -> prereqs.computeIfAbsent(rs.getObject("lesson_id", UUID.class), k -> new ArrayList<>())
                .add(rs.getObject("prerequisite_id", UUID.class)))
            .list();
        Set<UUID> completed = new HashSet<>();
        rows.stream().filter(r -> "COMPLETED".equals(r.progressStatus())).forEach(r -> completed.add(r.id()));

        List<LessonProgressDto> lessons = new ArrayList<>();
        LessonRow next = null;
        LessonRow review = null;
        for (LessonRow r : rows) {
            List<String> missing = prereqs.getOrDefault(r.id(), List.of()).stream()
                .filter(p -> !completed.contains(p)).map(codeById::get).toList();
            String status;
            if (completed.contains(r.id())) status = "COMPLETED";
            else if (!missing.isEmpty()) status = "LOCKED";
            else if (r.openAttempt() != null || r.progressStatus() != null) status = "IN_PROGRESS";
            else status = "AVAILABLE";
            if (next == null && ("AVAILABLE".equals(status) || "IN_PROGRESS".equals(status))) next = r;
            if ("COMPLETED".equals(status) && r.best() != null && r.best() < REVIEW_BELOW_PERCENT
                && (review == null || r.best() < review.best())) {
                review = r;
            }
            lessons.add(new LessonProgressDto(r.code(), status, r.best(), r.last(), r.attempts(), r.seconds(),
                r.openAttempt(), r.lastActivity(), missing));
        }
        LessonRow stageOf = next != null ? next : rows.isEmpty() ? null : rows.get(rows.size() - 1);
        StageRefDto stage = stageOf == null ? null
            : new StageRefDto(stageOf.stageCode(), stageOf.stagePosition(), stageOf.stageTitleUz());
        return new Computed(rows, lessons, next, review, stage, completed.size());
    }

    public CourseProgress courseProgress(UUID userId, String courseCode) {
        Computed c = compute(userId, courseCode);
        return new CourseProgress(courseCode, c.completed(), c.rows().size(), c.currentStage(), ref(c.next()),
            ref(c.review()), c.lessons());
    }

    public LessonRefDto nextLesson(UUID userId) {
        return ref(compute(userId, DEFAULT_COURSE).next());
    }

    // ---- dashboard ---------------------------------------------------------------------------

    public ProgressSummary summary(UUID userId, String courseCode) {
        Computed c = compute(userId, courseCode);

        record Scores(Integer avg, Integer best, int count) {
        }
        Scores scores = jdbc.sql("""
                SELECT round(avg(percent))::int AS avg, max(percent) AS best, count(*) AS n
                FROM lesson_attempts WHERE user_id = :u AND status = 'COMPLETED'""")
            .param("u", userId)
            .query((rs, n) -> new Scores((Integer) rs.getObject("avg", Integer.class),
                (Integer) rs.getObject("best", Integer.class), rs.getInt("n")))
            .single();

        record Answers(int total, int correct, int incorrect) {
        }
        Answers answers = jdbc.sql("""
                SELECT count(*) FILTER (WHERE NOT skipped) AS total,
                       count(*) FILTER (WHERE correct) AS correct,
                       count(*) FILTER (WHERE NOT correct AND NOT skipped) AS incorrect
                FROM (SELECT correct, coalesce((answer ->> 'skipped')::boolean, false) AS skipped
                      FROM exercise_attempts WHERE user_id = :u) a""")
            .param("u", userId)
            .query((rs, n) -> new Answers(rs.getInt("total"), rs.getInt("correct"), rs.getInt("incorrect")))
            .single();

        List<TopicStat> topics = jdbc.sql("""
                SELECT e.topic, count(*) AS answers, count(*) FILTER (WHERE ea.correct) AS correct
                FROM exercise_attempts ea JOIN exercises e ON e.id = ea.exercise_id
                WHERE ea.user_id = :u AND NOT coalesce((ea.answer ->> 'skipped')::boolean, false)
                GROUP BY e.topic""")
            .param("u", userId)
            .query((rs, n) -> {
                int total = rs.getInt("answers");
                int correct = rs.getInt("correct");
                int accuracy = (int) Math.round(100.0 * correct / total);
                return new TopicStat(rs.getString("topic"), total, correct, accuracy,
                    total >= WEAK_MIN_ANSWERS && accuracy < WEAK_BELOW_PERCENT);
            })
            .list().stream()
            .sorted((a, b) -> a.accuracyPercent() != b.accuracyPercent()
                ? Integer.compare(a.accuracyPercent(), b.accuracyPercent())
                : Integer.compare(b.answers(), a.answers()))
            .toList();

        VocabularyStats vocab = jdbc.sql("""
                SELECT count(*) AS practiced,
                       count(*) FILTER (WHERE last_correct) AS retained,
                       count(*) FILTER (WHERE last_correct AND correct_count >= 2) AS mastered
                FROM user_vocabulary WHERE user_id = :u""")
            .param("u", userId)
            .query((rs, n) -> {
                int practiced = rs.getInt("practiced");
                int retained = rs.getInt("retained");
                return new VocabularyStats(practiced, retained, rs.getInt("mastered"),
                    practiced == 0 ? null : (int) Math.round(100.0 * retained / practiced));
            })
            .single();

        int seconds = jdbc.sql("SELECT coalesce(sum(active_seconds), 0) FROM lesson_attempts WHERE user_id = :u")
            .param("u", userId).query(Integer.class).single();

        List<RecentAttempt> recent = jdbc.sql("""
                SELECT a.id, l.code, l.title_uz, a.percent, a.passed, a.completed_at
                FROM lesson_attempts a JOIN lessons l ON l.id = a.lesson_id
                WHERE a.user_id = :u AND a.status = 'COMPLETED'
                ORDER BY a.completed_at DESC LIMIT 10""")
            .param("u", userId)
            .query((rs, n) -> new RecentAttempt(rs.getObject("id", UUID.class), rs.getString("code"),
                rs.getString("title_uz"), rs.getInt("percent"), rs.getBoolean("passed"),
                instant(rs.getTimestamp("completed_at"))))
            .list();

        Integer accuracy = answers.total() == 0 ? null : (int) Math.round(100.0 * answers.correct() / answers.total());
        return new ProgressSummary(courseCode, c.completed(), c.rows().size(), c.currentStage(), ref(c.next()),
            ref(c.review()), scores.avg(), scores.best(), scores.count(), answers.total(), answers.correct(),
            answers.incorrect(), accuracy, seconds, topics, topics.stream().filter(TopicStat::weak).toList(), vocab,
            recent);
    }

    private static LessonRefDto ref(LessonRow r) {
        return r == null ? null : new LessonRefDto(r.code(), r.titleUz());
    }

    private static Instant instant(Timestamp ts) {
        return ts == null ? null : ts.toInstant();
    }
}
