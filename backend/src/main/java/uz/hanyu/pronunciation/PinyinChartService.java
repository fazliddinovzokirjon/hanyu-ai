package uz.hanyu.pronunciation;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import uz.hanyu.pronunciation.PronunciationDtos.Chart;
import uz.hanyu.pronunciation.PronunciationDtos.PairWord;
import uz.hanyu.pronunciation.PronunciationDtos.Syllable;
import uz.hanyu.pronunciation.PronunciationDtos.ToneExample;
import uz.hanyu.pronunciation.PronunciationDtos.TonePairs;

/**
 * The pinyin chart and tone-pair word bank. Reference data is immutable (Flyway seed V8), so it is
 * read once and kept in memory; the drill generator uses the same snapshot.
 */
@Service
public class PinyinChartService {

    static final List<String> INITIALS = List.of("", "b", "p", "m", "f", "d", "t", "n", "l", "g", "k", "h", "j", "q",
        "x", "zh", "ch", "sh", "r", "z", "c", "s");
    static final List<String> FINALS = List.of("a", "o", "e", "i", "u", "ü", "ai", "ei", "ao", "ou", "an", "en", "ang",
        "eng", "ong", "er", "ia", "ie", "iao", "iu", "ian", "in", "iang", "ing", "iong", "ua", "uo", "uai", "ui", "uan",
        "un", "uang", "ueng", "üe", "üan", "ün");

    /** One example character: the syllable and tone a device voice will produce when it reads {@code hanzi}. */
    record Example(String syllable, int tone, String pinyin, String hanzi, String glossEn, Integer hsk3Level) {
        String key() {
            return syllable + tone;
        }
    }

    record Word(String hanzi, String pinyin, int tone1, int tone2, String glossEn, Integer hsk3Level) {
        String pattern() {
            return tone1 + "-" + tone2;
        }
    }

    record Snapshot(Chart chart, Map<String, Example> examples, Map<String, List<Example>> bySyllable,
                    List<Word> words, Map<String, Word> wordsByHanzi) {
    }

    private final JdbcClient jdbc;
    private volatile Snapshot snapshot;

    public PinyinChartService(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public Chart chart() {
        return snapshot().chart();
    }

    public TonePairs tonePairs() {
        return new TonePairs(snapshot().words().stream()
            .map(w -> new PairWord(w.hanzi(), w.pinyin(), w.tone1(), w.tone2(), w.glossEn(), w.hsk3Level())).toList());
    }

    Snapshot snapshot() {
        Snapshot s = snapshot;
        if (s == null) {
            synchronized (this) {
                if (snapshot == null) snapshot = load();
                s = snapshot;
            }
        }
        return s;
    }

    private Snapshot load() {
        List<Example> examples = jdbc.sql("""
                SELECT syllable, tone, pinyin, hanzi, gloss_en, hsk3_level FROM pinyin_tone_examples
                ORDER BY syllable, tone""")
            .query((rs, n) -> new Example(rs.getString(1), rs.getInt(2), rs.getString(3), rs.getString(4),
                rs.getString(5), (Integer) rs.getObject(6, Integer.class)))
            .list();
        Map<String, Example> byKey = new LinkedHashMap<>();
        Map<String, List<Example>> bySyllable = new LinkedHashMap<>();
        for (Example e : examples) {
            byKey.put(e.key(), e);
            bySyllable.computeIfAbsent(e.syllable(), k -> new ArrayList<>()).add(e);
        }
        record Row(String syllable, String initial, String fin) {
        }
        List<Row> rows = jdbc.sql("SELECT syllable, initial, final FROM pinyin_syllables")
            .query((rs, n) -> new Row(rs.getString(1), rs.getString(2), rs.getString(3))).list();
        List<Syllable> syllables = rows.stream()
            .sorted(Comparator.comparingInt((Row r) -> FINALS.indexOf(r.fin())).thenComparingInt(r -> INITIALS.indexOf(r.initial())))
            .map(r -> new Syllable(r.syllable(), r.initial(), r.fin(),
                bySyllable.getOrDefault(r.syllable(), List.of()).stream()
                    .map(e -> new ToneExample(e.tone(), e.pinyin(), e.hanzi(), e.glossEn(), e.hsk3Level())).toList()))
            .toList();
        List<Word> words = jdbc.sql("""
                SELECT hanzi, pinyin, tone1, tone2, gloss_en, hsk3_level FROM tone_pair_words
                ORDER BY tone1, tone2, hsk3_level NULLS LAST, hanzi""")
            .query((rs, n) -> new Word(rs.getString(1), rs.getString(2), rs.getInt(3), rs.getInt(4), rs.getString(5),
                (Integer) rs.getObject(6, Integer.class)))
            .list();
        Map<String, Word> byHanzi = new LinkedHashMap<>();
        words.forEach(w -> byHanzi.put(w.hanzi(), w));
        Chart chart = new Chart(INITIALS, FINALS, syllables, examples.size(),
            "CC-CEDICT (CC BY-SA 4.0); HSK lists (MIT)");
        return new Snapshot(chart, byKey, bySyllable, words, byHanzi);
    }
}
