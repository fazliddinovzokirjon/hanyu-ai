package uz.hanyu.vocab;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import uz.hanyu.common.NotFoundException;
import uz.hanyu.learning.LearningDtos.SentenceDto;
import uz.hanyu.vocab.VocabDtos.CategoryDto;
import uz.hanyu.vocab.VocabDtos.DictionaryWord;
import uz.hanyu.vocab.VocabDtos.LessonRef;
import uz.hanyu.vocab.VocabDtos.SearchResult;

/** The public dictionary over the existing, verified vocabulary rows (nothing is copied). */
@Service
@Transactional(readOnly = true)
public class VocabularyService {

    private final JdbcClient jdbc;

    public VocabularyService(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public List<CategoryDto> categories() {
        return jdbc.sql("""
                SELECT c.code, c.position, c.title_uz, count(v.id) AS n
                FROM vocabulary_categories c LEFT JOIN vocabulary v ON v.category_code = c.code
                GROUP BY c.code ORDER BY c.position""")
            .query((rs, n) -> new CategoryDto(rs.getString("code"), rs.getInt("position"), rs.getString("title_uz"),
                rs.getInt("n")))
            .list();
    }

    /**
     * Search by characters, pinyin (with or without tone marks and spaces; ü may be typed as v),
     * Uzbek or English meaning. Filters: category, HSK 3.0 level.
     */
    public SearchResult search(String q, String category, Integer hsk, int offset, int limit) {
        String needle = q == null ? "" : q.trim();
        String pinyin = normalizePinyin(needle);
        String where = """
                WHERE (:category::text IS NULL OR v.category_code = :category)
                  AND (:hsk::int IS NULL OR v.hsk3_level = :hsk)
                  AND (:q = '' OR v.hanzi LIKE '%' || :q || '%'
                       OR (:py <> '' AND v.pinyin_search LIKE '%' || :py || '%')
                       OR lower(v.meaning_uz) LIKE '%' || lower(:q) || '%'
                       OR lower(coalesce(v.meaning_en, '')) LIKE '%' || lower(:q) || '%')""";
        int total = jdbc.sql("SELECT count(*) FROM vocabulary v " + where)
            .param("category", category).param("hsk", hsk).param("q", needle).param("py", pinyin)
            .query(Integer.class).single();
        // Exact matches first, then by first lesson the word appears in.
        List<UUID> ids = jdbc.sql("""
                SELECT v.id FROM vocabulary v
                LEFT JOIN (SELECT lv.vocabulary_id, min(l.position * 1000 + lv.position) AS ord
                           FROM lesson_vocabulary lv JOIN lessons l ON l.id = lv.lesson_id GROUP BY lv.vocabulary_id) o
                       ON o.vocabulary_id = v.id
                """ + where + """
                ORDER BY (v.hanzi = :q OR v.pinyin_search = :py) DESC, o.ord NULLS LAST, v.hanzi
                OFFSET :offset LIMIT :limit""")
            .param("category", category).param("hsk", hsk).param("q", needle).param("py", pinyin)
            .param("offset", offset).param("limit", limit)
            .query(UUID.class).list();
        return new SearchResult(total, offset, limit, words(ids));
    }

    /** Everything, for the offline copy (131 words today). */
    public List<DictionaryWord> all() {
        return words(jdbc.sql("""
                SELECT v.id FROM vocabulary v
                LEFT JOIN (SELECT lv.vocabulary_id, min(l.position * 1000 + lv.position) AS ord
                           FROM lesson_vocabulary lv JOIN lessons l ON l.id = lv.lesson_id GROUP BY lv.vocabulary_id) o
                       ON o.vocabulary_id = v.id
                ORDER BY o.ord NULLS LAST, v.hanzi""").query(UUID.class).list());
    }

    public DictionaryWord get(UUID id) {
        List<DictionaryWord> w = words(List.of(id));
        if (w.isEmpty()) throw new NotFoundException("Word not found");
        return w.get(0);
    }

    /** Loads full words (examples + lessons) preserving the order of {@code ids}. */
    public List<DictionaryWord> words(Collection<UUID> ids) {
        if (ids.isEmpty()) return List.of();
        Map<UUID, List<SentenceDto>> examples = new LinkedHashMap<>();
        jdbc.sql("""
                SELECT ve.vocabulary_id, s.id, s.hanzi, s.pinyin, s.translation_uz, s.review_status, s.uz_review_status
                FROM vocabulary_examples ve JOIN sentences s ON s.id = ve.sentence_id
                WHERE ve.vocabulary_id IN (:ids) ORDER BY ve.position""")
            .param("ids", ids)
            .query((rs, n) -> examples.computeIfAbsent(rs.getObject("vocabulary_id", UUID.class), k -> new ArrayList<>())
                .add(new SentenceDto(rs.getObject("id", UUID.class), rs.getString("hanzi"), rs.getString("pinyin"),
                    rs.getString("translation_uz"), rs.getString("review_status"), rs.getString("uz_review_status"))))
            .list();
        Map<UUID, List<LessonRef>> lessons = new LinkedHashMap<>();
        jdbc.sql("""
                SELECT lv.vocabulary_id, l.code, l.title_uz FROM lesson_vocabulary lv JOIN lessons l ON l.id = lv.lesson_id
                WHERE lv.vocabulary_id IN (:ids) AND l.published ORDER BY l.position""")
            .param("ids", ids)
            .query((rs, n) -> lessons.computeIfAbsent(rs.getObject("vocabulary_id", UUID.class), k -> new ArrayList<>())
                .add(new LessonRef(rs.getString("code"), rs.getString("title_uz"))))
            .list();
        Map<UUID, DictionaryWord> byId = new LinkedHashMap<>();
        jdbc.sql("SELECT * FROM vocabulary WHERE id IN (:ids)").param("ids", ids)
            .query((rs, n) -> map(rs, examples, lessons))
            .list().forEach(w -> byId.put(w.id(), w));
        return ids.stream().map(byId::get).filter(w -> w != null).toList();
    }

    private static DictionaryWord map(ResultSet rs, Map<UUID, List<SentenceDto>> examples,
                                      Map<UUID, List<LessonRef>> lessons) throws SQLException {
        UUID id = rs.getObject("id", UUID.class);
        List<Integer> tones = Arrays.stream((Short[]) rs.getArray("tones").getArray()).map(Short::intValue).toList();
        return new DictionaryWord(id, rs.getString("hanzi"), rs.getString("pinyin"), tones, rs.getString("part_of_speech"),
            rs.getString("meaning_uz"), rs.getString("meaning_en"), rs.getString("usage_note_uz"),
            (Integer) rs.getObject("hsk2_level", Integer.class), (Integer) rs.getObject("hsk3_level", Integer.class),
            rs.getString("category_code"), rs.getString("review_status"), rs.getString("uz_review_status"),
            examples.getOrDefault(id, List.of()), lessons.getOrDefault(id, List.of()));
    }

    /** "Nǐ hǎo", "ni hao", "NIHAO" → "nihao"; "nü"/"nu:"/"nv" → "nv". Same rule as the generated column. */
    static String normalizePinyin(String s) {
        // Decompose first: precomposed ǚ is u + diaeresis + caron, and must become v like ü.
        String decomposed = Normalizer.normalize(s.toLowerCase(Locale.ROOT), Normalizer.Form.NFD)
            .replace("u\u0308", "v").replace("u:", "v");
        return decomposed.replaceAll("\\p{M}", "").replaceAll("[^a-z]", "");
    }
}
