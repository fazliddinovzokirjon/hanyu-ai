package uz.hanyu.learning;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.Array;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import uz.hanyu.common.NotFoundException;
import uz.hanyu.learning.LearningDtos.CourseDetail;
import uz.hanyu.learning.LearningDtos.CourseSummary;
import uz.hanyu.learning.LearningDtos.ExerciseDto;
import uz.hanyu.learning.LearningDtos.LessonDetail;
import uz.hanyu.learning.LearningDtos.LessonRefDto;
import uz.hanyu.learning.LearningDtos.LessonSummary;
import uz.hanyu.learning.LearningDtos.LevelDto;
import uz.hanyu.learning.LearningDtos.SectionDto;
import uz.hanyu.learning.LearningDtos.SentenceDto;
import uz.hanyu.learning.LearningDtos.SourceDto;
import uz.hanyu.learning.LearningDtos.StageWithLessons;
import uz.hanyu.learning.LearningDtos.WordDto;

/**
 * Read model of the (Flyway-seeded, read-only) course content. Plain SQL via {@link JdbcClient}:
 * the content is immutable for the application, so there is no entity behaviour to model.
 */
@Service
@Transactional(readOnly = true)
public class CourseQueryService {

    /** Internal view of an exercise, including the server-only solution. */
    public record ExerciseDef(UUID id, UUID lessonId, String part, int position, String type, String topic,
                              JsonNode prompt, JsonNode solution, String explanationUz, int points) {
    }

    /** Internal view of a lesson used by the attempt engine. */
    public record LessonRef(UUID id, String code, String titleUz, int passPercent, int stepCount) {
    }

    private final JdbcClient jdbc;
    private final ObjectMapper json;

    public CourseQueryService(JdbcClient jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    // ---- courses -----------------------------------------------------------------------------

    public List<CourseSummary> listCourses() {
        return jdbc.sql("""
                SELECT c.code, c.title_uz,
                       count(DISTINCT s.id) AS stages,
                       count(l.id) AS lessons
                FROM courses c
                LEFT JOIN learning_stages s ON s.course_id = c.id
                LEFT JOIN lessons l ON l.stage_id = s.id AND l.published
                GROUP BY c.code, c.title_uz
                ORDER BY c.code""")
            .query((rs, n) -> new CourseSummary(rs.getString("code"), rs.getString("title_uz"),
                rs.getInt("stages"), rs.getInt("lessons")))
            .list();
    }

    public CourseDetail getCourse(String code) {
        record CourseRow(UUID id, String code, String titleUz) {
        }
        CourseRow course = jdbc.sql("SELECT id, code, title_uz FROM courses WHERE code = :code")
            .param("code", code)
            .query((rs, n) -> new CourseRow(rs.getObject("id", UUID.class), rs.getString("code"), rs.getString("title_uz")))
            .optional()
            .orElseThrow(() -> new NotFoundException("Course not found: " + code));

        Map<UUID, List<String>> prereqs = prerequisiteCodes();
        record StageRow(short id, StageWithLessons stage) {
        }
        List<StageRow> stages = jdbc.sql("""
                SELECT s.id, s.code, s.position, s.title_uz, s.title_zh, s.title_pinyin, s.description_uz,
                       lv.code AS level_code, lv.title_uz AS level_title, lv.hsk_equivalent
                FROM learning_stages s JOIN learning_levels lv ON lv.code = s.level_code
                WHERE s.course_id = :course ORDER BY s.position""")
            .param("course", course.id())
            .query((rs, n) -> new StageRow(rs.getShort("id"), new StageWithLessons(rs.getString("code"),
                rs.getInt("position"), rs.getString("title_uz"), rs.getString("title_zh"), rs.getString("title_pinyin"),
                rs.getString("description_uz"),
                new LevelDto(rs.getString("level_code"), rs.getString("level_title"), rs.getString("hsk_equivalent")),
                new ArrayList<>())))
            .list();
        Map<Short, List<LessonSummary>> byStage = new LinkedHashMap<>();
        stages.forEach(s -> byStage.put(s.id(), s.stage().lessons()));

        jdbc.sql("""
                SELECT l.id, l.stage_id, l.code, l.position, l.kind, l.title_uz, l.title_zh, l.title_pinyin,
                       l.summary_uz, l.estimated_minutes,
                       count(e.id) FILTER (WHERE e.part = 'PRACTICE') AS practice,
                       count(e.id) FILTER (WHERE e.part = 'ASSESSMENT') AS assessment
                FROM lessons l
                JOIN learning_stages s ON s.id = l.stage_id
                LEFT JOIN exercises e ON e.lesson_id = l.id
                WHERE s.course_id = :course AND l.published
                GROUP BY l.id
                ORDER BY l.position""")
            .param("course", course.id())
            .query((rs, n) -> {
                UUID id = rs.getObject("id", UUID.class);
                byStage.get(rs.getShort("stage_id")).add(new LessonSummary(rs.getString("code"), rs.getInt("position"),
                    rs.getString("kind"), rs.getString("title_uz"), rs.getString("title_zh"),
                    rs.getString("title_pinyin"), rs.getString("summary_uz"), rs.getInt("estimated_minutes"),
                    prereqs.getOrDefault(id, List.of()), rs.getInt("practice"), rs.getInt("assessment")));
                return id;
            })
            .list();
        return new CourseDetail(course.code(), course.titleUz(), stages.stream().map(StageRow::stage).toList());
    }

    private Map<UUID, List<String>> prerequisiteCodes() {
        Map<UUID, List<String>> out = new LinkedHashMap<>();
        jdbc.sql("""
                SELECT lp.lesson_id, p.code FROM lesson_prerequisites lp
                JOIN lessons p ON p.id = lp.prerequisite_id ORDER BY p.position""")
            .query((rs, n) -> out.computeIfAbsent(rs.getObject("lesson_id", UUID.class), k -> new ArrayList<>())
                .add(rs.getString("code")))
            .list();
        return out;
    }

    // ---- lesson ------------------------------------------------------------------------------

    public LessonDetail getLesson(String code) {
        record Row(UUID id, LessonDetail partial) {
        }
        Row row = jdbc.sql("""
                SELECT l.id, l.code, c.code AS course_code, s.code AS stage_code, s.position AS stage_position,
                       l.position, l.kind, l.title_uz, l.title_zh, l.title_pinyin, l.summary_uz, l.objectives_uz,
                       l.estimated_minutes, l.pass_percent, l.uz_review_status
                FROM lessons l JOIN learning_stages s ON s.id = l.stage_id JOIN courses c ON c.id = s.course_id
                WHERE l.code = :code AND l.published""")
            .param("code", code)
            .query((rs, n) -> new Row(rs.getObject("id", UUID.class), new LessonDetail(rs.getString("code"),
                rs.getString("course_code"), rs.getString("stage_code"), rs.getInt("stage_position"),
                rs.getInt("position"), rs.getString("kind"), rs.getString("title_uz"), rs.getString("title_zh"),
                rs.getString("title_pinyin"), rs.getString("summary_uz"), stringList(rs.getString("objectives_uz")),
                rs.getInt("estimated_minutes"), rs.getInt("pass_percent"), rs.getString("uz_review_status"),
                null, null, null, null, null, null)))
            .optional()
            .orElseThrow(() -> new NotFoundException("Lesson not found: " + code));
        UUID lessonId = row.id();
        LessonDetail p = row.partial();

        List<LessonRefDto> prerequisites = jdbc.sql("""
                SELECT p.code, p.title_uz FROM lesson_prerequisites lp JOIN lessons p ON p.id = lp.prerequisite_id
                WHERE lp.lesson_id = :id ORDER BY p.position""")
            .param("id", lessonId)
            .query((rs, n) -> new LessonRefDto(rs.getString("code"), rs.getString("title_uz")))
            .list();

        List<WordDto> vocabulary = words("""
                SELECT v.* FROM lesson_vocabulary lv JOIN vocabulary v ON v.id = lv.vocabulary_id
                WHERE lv.lesson_id = :id ORDER BY lv.position""", lessonId);
        Map<UUID, WordDto> wordById = new LinkedHashMap<>();
        vocabulary.forEach(w -> wordById.put(w.id(), w));

        record SectionRow(UUID id, int position, String kind, String titleUz, JsonNode body) {
        }
        List<SectionRow> sectionRows = jdbc.sql("""
                SELECT id, position, kind, title_uz, body FROM lesson_sections WHERE lesson_id = :id ORDER BY position""")
            .param("id", lessonId)
            .query((rs, n) -> new SectionRow(rs.getObject("id", UUID.class), rs.getInt("position"), rs.getString("kind"),
                rs.getString("title_uz"), parse(rs.getString("body"))))
            .list();

        // Section items: words not in the lesson list (rare) are loaded on demand.
        record Item(UUID sectionId, UUID vocabularyId, UUID sentenceId) {
        }
        List<Item> items = jdbc.sql("""
                SELECT i.section_id, i.vocabulary_id, i.sentence_id FROM lesson_section_items i
                JOIN lesson_sections s ON s.id = i.section_id WHERE s.lesson_id = :id ORDER BY i.section_id, i.position""")
            .param("id", lessonId)
            .query((rs, n) -> new Item(rs.getObject("section_id", UUID.class), rs.getObject("vocabulary_id", UUID.class),
                rs.getObject("sentence_id", UUID.class)))
            .list();
        List<UUID> missingWords = items.stream().map(Item::vocabularyId)
            .filter(v -> v != null && !wordById.containsKey(v)).distinct().toList();
        if (!missingWords.isEmpty()) {
            words("SELECT v.* FROM vocabulary v WHERE v.id IN (:ids)", missingWords).forEach(w -> wordById.put(w.id(), w));
        }
        List<UUID> sentenceIds = items.stream().map(Item::sentenceId).filter(v -> v != null).distinct().toList();
        Map<UUID, SentenceDto> sentenceById = new LinkedHashMap<>();
        if (!sentenceIds.isEmpty()) {
            jdbc.sql("SELECT * FROM sentences WHERE id IN (:ids)").param("ids", sentenceIds)
                .query((rs, n) -> sentence(rs)).list().forEach(s -> sentenceById.put(s.id(), s));
        }
        List<SectionDto> sections = sectionRows.stream().map(s -> {
            List<WordDto> sw = items.stream().filter(i -> i.sectionId().equals(s.id()) && i.vocabularyId() != null)
                .map(i -> wordById.get(i.vocabularyId())).toList();
            List<SentenceDto> ss = items.stream().filter(i -> i.sectionId().equals(s.id()) && i.sentenceId() != null)
                .map(i -> sentenceById.get(i.sentenceId())).toList();
            return new SectionDto(s.position(), s.kind(), s.titleUz(), s.body(), sw, ss);
        }).toList();

        List<ExerciseDto> exercises = exercises(lessonId).stream()
            .map(e -> new ExerciseDto(e.id(), e.part(), e.position(), e.type(), e.topic(), e.prompt())).toList();

        List<SourceDto> sources = jdbc.sql("SELECT code, title, url, license FROM content_sources ORDER BY code")
            .query((rs, n) -> new SourceDto(rs.getString("code"), rs.getString("title"), rs.getString("url"),
                rs.getString("license")))
            .list();

        return new LessonDetail(p.code(), p.courseCode(), p.stageCode(), p.stagePosition(), p.position(), p.kind(),
            p.titleUz(), p.titleZh(), p.titlePinyin(), p.summaryUz(), p.objectivesUz(), p.estimatedMinutes(),
            p.passPercent(), p.uzReviewStatus(), prerequisites, vocabulary, sections,
            exercises.stream().filter(e -> "PRACTICE".equals(e.part())).toList(),
            exercises.stream().filter(e -> "ASSESSMENT".equals(e.part())).toList(), sources);
    }

    // ---- internal accessors for the attempt engine -------------------------------------------

    public LessonRef lessonRef(String code) {
        return jdbc.sql("""
                SELECT l.id, l.code, l.title_uz, l.pass_percent,
                       (SELECT count(*) FROM lesson_sections s WHERE s.lesson_id = l.id)
                     + (SELECT count(*) FROM exercises e WHERE e.lesson_id = l.id) AS steps
                FROM lessons l WHERE l.code = :code AND l.published""")
            .param("code", code)
            .query((rs, n) -> new LessonRef(rs.getObject("id", UUID.class), rs.getString("code"),
                rs.getString("title_uz"), rs.getInt("pass_percent"), rs.getInt("steps")))
            .optional()
            .orElseThrow(() -> new NotFoundException("Lesson not found: " + code));
    }

    public LessonRef lessonRef(UUID id) {
        String code = jdbc.sql("SELECT code FROM lessons WHERE id = :id").param("id", id).query(String.class).single();
        return lessonRef(code);
    }

    public List<ExerciseDef> exercises(UUID lessonId) {
        return jdbc.sql("""
                SELECT id, lesson_id, part, position, type, topic, prompt, solution, explanation_uz, points
                FROM exercises WHERE lesson_id = :id ORDER BY part DESC, position""")
            .param("id", lessonId)
            .query((rs, n) -> new ExerciseDef(rs.getObject("id", UUID.class), rs.getObject("lesson_id", UUID.class),
                rs.getString("part"), rs.getInt("position"), rs.getString("type"), rs.getString("topic"),
                parse(rs.getString("prompt")), parse(rs.getString("solution")), rs.getString("explanation_uz"),
                rs.getInt("points")))
            .list();
    }

    public List<UUID> exerciseVocabulary(UUID exerciseId) {
        return jdbc.sql("SELECT vocabulary_id FROM exercise_vocabulary WHERE exercise_id = :id")
            .param("id", exerciseId).query(UUID.class).list();
    }

    // ---- mapping -----------------------------------------------------------------------------

    private List<WordDto> words(String sql, Object idOrIds) {
        List<ResultSetWord> rows = jdbc.sql(sql)
            .param(idOrIds instanceof Collection<?> ? "ids" : "id", idOrIds)
            .query((rs, n) -> ResultSetWord.of(rs))
            .list();
        if (rows.isEmpty()) return List.of();
        Map<UUID, List<SentenceDto>> examples = new LinkedHashMap<>();
        jdbc.sql("""
                SELECT ve.vocabulary_id, s.* FROM vocabulary_examples ve JOIN sentences s ON s.id = ve.sentence_id
                WHERE ve.vocabulary_id IN (:ids) ORDER BY ve.position""")
            .param("ids", rows.stream().map(ResultSetWord::id).toList())
            .query((rs, n) -> examples.computeIfAbsent(rs.getObject("vocabulary_id", UUID.class), k -> new ArrayList<>())
                .add(sentence(rs)))
            .list();
        return rows.stream().map(r -> r.toDto(examples.getOrDefault(r.id(), List.of()))).toList();
    }

    private record ResultSetWord(UUID id, String hanzi, String pinyin, String pinyinNumeric, List<Integer> tones,
                                 String pos, String meaningUz, String meaningEn, String noteUz, Integer hsk2,
                                 Integer hsk3, String audioUrl, String review, String uzReview) {
        static ResultSetWord of(ResultSet rs) throws SQLException {
            Array tones = rs.getArray("tones");
            List<Integer> t = Arrays.stream((Short[]) tones.getArray()).map(Short::intValue).toList();
            return new ResultSetWord(rs.getObject("id", UUID.class), rs.getString("hanzi"), rs.getString("pinyin"),
                rs.getString("pinyin_numeric"), t, rs.getString("part_of_speech"), rs.getString("meaning_uz"),
                rs.getString("meaning_en"), rs.getString("usage_note_uz"), (Integer) rs.getObject("hsk2_level", Integer.class),
                (Integer) rs.getObject("hsk3_level", Integer.class), rs.getString("audio_url"), rs.getString("review_status"),
                rs.getString("uz_review_status"));
        }

        WordDto toDto(List<SentenceDto> examples) {
            return new WordDto(id, hanzi, pinyin, pinyinNumeric, tones, pos, meaningUz, meaningEn, noteUz, hsk2, hsk3,
                audioUrl, review, uzReview, examples);
        }
    }

    private static SentenceDto sentence(ResultSet rs) throws SQLException {
        return new SentenceDto(rs.getObject("id", UUID.class), rs.getString("hanzi"), rs.getString("pinyin"),
            rs.getString("translation_uz"), rs.getString("review_status"), rs.getString("uz_review_status"));
    }

    private JsonNode parse(String text) {
        try {
            return json.readTree(text);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Invalid JSON in content", e);
        }
    }

    private List<String> stringList(String text) {
        List<String> out = new ArrayList<>();
        parse(text).forEach(n -> out.add(n.asText()));
        return out;
    }
}
