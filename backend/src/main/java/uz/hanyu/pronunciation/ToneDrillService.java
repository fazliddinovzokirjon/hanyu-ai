package uz.hanyu.pronunciation;

import java.security.SecureRandom;
import java.sql.Date;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;
import java.util.function.ToDoubleFunction;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import uz.hanyu.common.ApiException;
import uz.hanyu.common.ErrorCode;
import uz.hanyu.pronunciation.PinyinChartService.Example;
import uz.hanyu.pronunciation.PinyinChartService.Snapshot;
import uz.hanyu.pronunciation.PinyinChartService.Word;
import uz.hanyu.pronunciation.PronunciationDtos.Accuracy;
import uz.hanyu.pronunciation.PronunciationDtos.AnswerRequest;
import uz.hanyu.pronunciation.PronunciationDtos.AnswerResult;
import uz.hanyu.pronunciation.PronunciationDtos.DrillOption;
import uz.hanyu.pronunciation.PronunciationDtos.DrillQuestion;
import uz.hanyu.pronunciation.PronunciationDtos.DrillSet;
import uz.hanyu.pronunciation.PronunciationDtos.Milestone;
import uz.hanyu.pronunciation.PronunciationDtos.ToneStats;
import uz.hanyu.vocab.ActivityService;

/**
 * Listening drills for tones and pinyin. A question is sent as a sealed token (answer inside, encrypted
 * and bound to the user) plus the hanzi the device voice must read; the server grades by opening the token.
 * Item selection is weighted towards the tones and tone pairs the learner gets wrong most often.
 */
@Service
public class ToneDrillService {

    public enum DrillType { TONE_ID, MINIMAL_PAIR, TONE_PAIR, PINYIN_DICTATION }

    static final Duration ITEM_TTL = Duration.ofHours(24);
    static final int MILESTONE_WINDOW = 50;
    static final int MILESTONE_MIN_ANSWERS = 30;
    static final int MILESTONE_PERCENT = 80;
    static final String SANDHI_NOTE = "THIRD_TONE_SANDHI";

    /** Pairs that learners commonly confuse, used to pick dictation distractors. */
    private static final List<List<String>> INITIAL_GROUPS = List.of(List.of("zh", "z", "j"), List.of("ch", "c", "q"),
        List.of("sh", "s", "x"), List.of("b", "p"), List.of("d", "t"), List.of("g", "k"), List.of("n", "l"),
        List.of("f", "h"), List.of("r", "l"), List.of("j", "q"), List.of("z", "c"), List.of("zh", "ch"));
    private static final List<List<String>> FINAL_GROUPS = List.of(List.of("an", "ang"), List.of("en", "eng"),
        List.of("in", "ing"), List.of("ian", "iang"), List.of("uan", "uang"), List.of("u", "ü"), List.of("un", "ün"),
        List.of("uan", "üan"), List.of("ie", "üe"), List.of("ong", "eng"));
    private static final List<String> PAIR_PATTERNS;

    static {
        List<String> p = new ArrayList<>();
        for (int a = 1; a <= 4; a++) for (int b = 1; b <= 5; b++) p.add(a + "-" + b);
        PAIR_PATTERNS = List.copyOf(p);
    }

    private final JdbcClient jdbc;
    private final PinyinChartService chart;
    private final ItemSealer sealer;
    private final ActivityService activity;
    private final SecureRandom random = new SecureRandom();

    public ToneDrillService(JdbcClient jdbc, PinyinChartService chart, ItemSealer sealer, ActivityService activity) {
        this.jdbc = jdbc;
        this.chart = chart;
        this.sealer = sealer;
        this.activity = activity;
    }

    // ---- question generation -----------------------------------------------------------------

    public DrillSet drill(UUID userId, DrillType type, int count) {
        Snapshot s = chart.snapshot();
        Instant now = activity.now();
        Map<String, int[]> history = history(userId, type);
        Map<String, Double> weights = new LinkedHashMap<>();
        List<DrillQuestion> questions = new ArrayList<>();
        Set<String> used = new HashSet<>();
        switch (type) {
            case TONE_ID -> {
                for (int t = 1; t <= 4; t++) weights.put(String.valueOf(t), weight(history.get(String.valueOf(t))));
                for (int i = 0; i < count; i++) {
                    int tone = Integer.parseInt(pickWeighted(weights));
                    Example e = pickUnused(s.examples().values().stream().filter(x -> x.tone() == tone).toList(),
                        Example::key, used);
                    if (e == null) continue;
                    List<String> options = List.of("1", "2", "3", "4");
                    questions.add(question(userId, type, e.key(), String.valueOf(tone), options, e.hanzi(), now,
                        options.stream().map(o -> new DrillOption(o, o)).toList()));
                }
            }
            case MINIMAL_PAIR -> {
                for (int t = 1; t <= 4; t++) weights.put(String.valueOf(t), weight(history.get(String.valueOf(t))));
                Map<String, Map<String, Integer>> confusion = confusion(userId);
                for (int i = 0; i < count; i++) {
                    int tone = Integer.parseInt(pickWeighted(weights));
                    Example e = pickUnused(s.examples().values().stream()
                        .filter(x -> x.tone() == tone && s.bySyllable().get(x.syllable()).size() >= 2).toList(),
                        Example::key, used);
                    if (e == null) continue;
                    String other = distractorTone(tone, confusion.getOrDefault(String.valueOf(tone), Map.of()));
                    List<String> options = new ArrayList<>(List.of(String.valueOf(tone), other));
                    Collections.shuffle(options, random);
                    questions.add(question(userId, type, e.key(), String.valueOf(tone), options, e.hanzi(), now,
                        options.stream().map(o -> new DrillOption(o, PinyinMarks.mark(e.syllable(), Integer.parseInt(o))))
                            .toList()));
                }
            }
            case TONE_PAIR -> {
                Map<String, List<Word>> byPattern = new LinkedHashMap<>();
                s.words().forEach(w -> byPattern.computeIfAbsent(w.pattern(), k -> new ArrayList<>()).add(w));
                for (String p : PAIR_PATTERNS) if (byPattern.containsKey(p)) weights.put(p, weight(history.get(p)));
                for (int i = 0; i < count; i++) {
                    String pattern = pickWeighted(weights);
                    Word w = pickUnused(byPattern.get(pattern), Word::hanzi, used);
                    if (w == null) continue;
                    List<String> options = new ArrayList<>(pairDistractors(pattern));
                    options.add(pattern);
                    Collections.shuffle(options, random);
                    questions.add(question(userId, type, w.hanzi(), pattern, options, w.hanzi(), now,
                        options.stream().map(o -> new DrillOption(o, o)).toList()));
                }
            }
            case PINYIN_DICTATION -> {
                Set<String> inventory = new HashSet<>();
                s.chart().syllables().forEach(x -> inventory.add(x.syllable()));
                List<Example> candidates = s.examples().values().stream()
                    .filter(e -> !confusables(e.syllable(), inventory).isEmpty()).toList();
                for (int i = 0; i < count; i++) {
                    Example e = pickUnused(candidates, Example::key, used);
                    if (e == null) continue;
                    List<String> others = new ArrayList<>(confusables(e.syllable(), inventory));
                    Collections.shuffle(others, random);
                    List<String> options = new ArrayList<>();
                    options.add(e.key());
                    others.stream().limit(3).forEach(o -> options.add(o + e.tone()));
                    Collections.shuffle(options, random);
                    questions.add(question(userId, type, e.key(), e.key(), options, e.hanzi(), now,
                        options.stream().map(o -> new DrillOption(o, label(type, o))).toList()));
                }
            }
        }
        double total = weights.values().stream().mapToDouble(Double::doubleValue).sum();
        Map<String, Integer> focus = new LinkedHashMap<>();
        weights.forEach((k, v) -> focus.put(k, (int) Math.round(100 * v / total)));
        return new DrillSet(type.name(), questions, focus);
    }

    private DrillQuestion question(UUID userId, DrillType type, String item, String expected, List<String> options,
                                   String speak, Instant now, List<DrillOption> labelled) {
        String token = sealer.seal(new DrillItem(UUID.randomUUID(), userId, type.name(), item, expected,
            List.copyOf(options), now));
        return new DrillQuestion(token, type.name(), speak, labelled);
    }

    /** Fewer answers or more mistakes → higher weight (Laplace-smoothed error rate). */
    static double weight(int[] answersAndCorrect) {
        int answers = answersAndCorrect == null ? 0 : answersAndCorrect[0];
        int wrong = answers - (answersAndCorrect == null ? 0 : answersAndCorrect[1]);
        return 1 + 4.0 * (wrong + 1) / (answers + 2);
    }

    private String pickWeighted(Map<String, Double> weights) {
        double r = random.nextDouble() * weights.values().stream().mapToDouble(Double::doubleValue).sum();
        String last = null;
        for (Map.Entry<String, Double> e : weights.entrySet()) {
            last = e.getKey();
            r -= e.getValue();
            if (r < 0) return last;
        }
        return last;
    }

    private <T> T pickUnused(List<T> items, java.util.function.Function<T, String> key, Set<String> used) {
        if (items == null || items.isEmpty()) return null;
        List<T> fresh = items.stream().filter(x -> !used.contains(key.apply(x))).toList();
        List<T> pool = fresh.isEmpty() ? items : fresh;
        T pick = pool.get(random.nextInt(pool.size()));
        used.add(key.apply(pick));
        return pick;
    }

    private String distractorTone(int tone, Map<String, Integer> confusedWith) {
        Map<String, Double> w = new LinkedHashMap<>();
        for (int t = 1; t <= 4; t++) {
            if (t == tone) continue;
            boolean classic = (tone == 2 && t == 3) || (tone == 3 && t == 2) || (tone == 1 && t == 4) || (tone == 4 && t == 1);
            w.put(String.valueOf(t), 1.0 + (classic ? 1.5 : 0) + confusedWith.getOrDefault(String.valueOf(t), 0));
        }
        return pickWeighted(w);
    }

    /** Three other tone patterns, preferring ones that share a tone with the answer. 3-3 never offers 2-3. */
    private List<String> pairDistractors(String pattern) {
        Map<String, Double> w = new LinkedHashMap<>();
        String[] ab = pattern.split("-");
        for (String p : PAIR_PATTERNS) {
            if (p.equals(pattern) || (pattern.equals("3-3") && p.equals("2-3"))) continue;
            String[] cd = p.split("-");
            w.put(p, ab[0].equals(cd[0]) || ab[1].equals(cd[1]) ? 3.0 : 1.0);
        }
        List<String> out = new ArrayList<>();
        while (out.size() < 3) {
            String p = pickWeighted(w);
            out.add(p);
            w.remove(p);
        }
        return out;
    }

    static List<String> confusables(String syllable, Set<String> inventory) {
        String initial = "";
        for (String i : PinyinChartService.INITIALS) {
            if (!i.isEmpty() && syllable.startsWith(i) && i.length() > initial.length()) initial = i;
        }
        String fin = syllable.substring(initial.length());
        if ((initial.equals("j") || initial.equals("q") || initial.equals("x")) && fin.startsWith("u")) {
            fin = "ü" + fin.substring(1); // written ju/quan/xue = jü/qüan/xüe
        }
        Set<String> out = new java.util.LinkedHashSet<>();
        if (!initial.isEmpty()) {
            for (List<String> g : INITIAL_GROUPS) {
                if (!g.contains(initial)) continue;
                for (String other : g) if (!other.equals(initial)) out.add(normalize(other, fin));
            }
        }
        for (List<String> g : FINAL_GROUPS) {
            if (!g.contains(fin)) continue;
            for (String other : g) if (!other.equals(fin)) out.add(normalize(initial, other));
        }
        out.remove(syllable);
        out.retainAll(inventory);
        return List.copyOf(out);
    }

    /** j/q/x write ü as u; other initials keep ü. Returns the written syllable. */
    private static String normalize(String initial, String fin) {
        if (initial.equals("j") || initial.equals("q") || initial.equals("x")) {
            if (fin.startsWith("u") && !fin.startsWith("ü")) return "#"; // ju = jü: plain u does not exist there
            return initial + fin.replace('ü', 'u');
        }
        if (initial.isEmpty()) return "#";
        return initial + fin;
    }

    private static String label(DrillType type, String option) {
        return switch (type) {
            case TONE_ID, TONE_PAIR -> option;
            case MINIMAL_PAIR -> option;
            case PINYIN_DICTATION -> PinyinMarks.mark(option.substring(0, option.length() - 1),
                option.charAt(option.length() - 1) - '0');
        };
    }

    // ---- grading -----------------------------------------------------------------------------

    @Transactional
    public AnswerResult answer(UUID userId, AnswerRequest req) {
        DrillItem item = sealer.open(req.token());
        if (item == null || !userId.equals(item.userId()) || item.id() == null || item.issuedAt() == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.DRILL_ITEM_INVALID, "Unknown drill item");
        }
        Instant now = activity.now();
        if (item.issuedAt().isAfter(now.plus(Duration.ofMinutes(5)))) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.DRILL_ITEM_INVALID, "Unknown drill item");
        }
        if (item.issuedAt().plus(ITEM_TTL).isBefore(now)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.DRILL_ITEM_EXPIRED, "Drill item expired");
        }
        if (!item.options().contains(req.choice())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.INVALID_ANSWER, "Choice is not one of the options");
        }
        DrillType type = DrillType.valueOf(item.type());
        boolean correct = req.choice().equals(item.expected());
        LocalDate date = activity.day(userId).dateOf(now);
        int inserted = jdbc.sql("""
                INSERT INTO tone_drill_attempts (user_id, drill_type, item, expected, chosen, correct, response_ms,
                                                 item_id, local_date, created_at)
                VALUES (:u, :t, :i, :e, :c, :ok, :ms, :id, :d, :now)
                ON CONFLICT (user_id, item_id) DO NOTHING""")
            .param("u", userId).param("t", type.name()).param("i", item.item()).param("e", item.expected())
            .param("c", req.choice()).param("ok", correct).param("ms", req.responseMs()).param("id", item.id())
            .param("d", Date.valueOf(date)).param("now", Timestamp.from(now))
            .update();
        if (inserted == 0) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.ALREADY_ANSWERED, "This item was already answered");
        }
        int seconds = req.responseMs() == null ? 0 : (int) Math.ceil(Math.min(req.responseMs(), 60_000) / 1000.0);
        activity.record(userId, ActivityService.Kind.EXERCISE_ANSWER, seconds);

        Snapshot s = chart.snapshot();
        String expectedLabel = switch (type) {
            case MINIMAL_PAIR -> PinyinMarks.mark(item.item().substring(0, item.item().length() - 1),
                Integer.parseInt(item.expected()));
            default -> label(type, item.expected());
        };
        if (type == DrillType.TONE_PAIR) {
            Word w = s.wordsByHanzi().get(item.item());
            return new AnswerResult(correct, item.expected(), expectedLabel, req.choice(), item.item(),
                w == null ? null : w.pinyin(), w == null ? null : w.glossEn(),
                "3-3".equals(item.expected()) ? SANDHI_NOTE : null);
        }
        Example e = s.examples().get(item.item());
        return new AnswerResult(correct, item.expected(), expectedLabel, req.choice(), e == null ? null : e.hanzi(),
            e == null ? null : e.pinyin(), e == null ? null : e.glossEn(), null);
    }

    // ---- statistics --------------------------------------------------------------------------

    /** answers / correct per expected value (tone digit or pattern) for the weighting of one drill type. */
    private Map<String, int[]> history(UUID userId, DrillType type) {
        if (type == DrillType.PINYIN_DICTATION) return Map.of();
        List<String> types = type == DrillType.TONE_PAIR ? List.of("TONE_PAIR") : List.of("TONE_ID", "MINIMAL_PAIR");
        Map<String, int[]> out = new LinkedHashMap<>();
        jdbc.sql("""
                SELECT expected, count(*) AS n, count(*) FILTER (WHERE correct) AS ok FROM tone_drill_attempts
                WHERE user_id = :u AND drill_type IN (:types) GROUP BY expected""")
            .param("u", userId).param("types", types)
            .query(rs -> {
                out.put(rs.getString("expected"), new int[] {rs.getInt("n"), rs.getInt("ok")});
            });
        return out;
    }

    private Map<String, Map<String, Integer>> confusion(UUID userId) {
        Map<String, Map<String, Integer>> out = new TreeMap<>();
        for (int t = 1; t <= 4; t++) out.put(String.valueOf(t), new TreeMap<>());
        jdbc.sql("""
                SELECT expected, chosen, count(*) AS n FROM tone_drill_attempts
                WHERE user_id = :u AND drill_type IN ('TONE_ID', 'MINIMAL_PAIR') GROUP BY expected, chosen""")
            .param("u", userId)
            .query(rs -> {
                out.computeIfAbsent(rs.getString("expected"), k -> new TreeMap<>()).put(rs.getString("chosen"), rs.getInt("n"));
            });
        return out;
    }

    private Map<String, Accuracy> grouped(UUID userId, String column, List<String> types, List<String> keys) {
        Map<String, Accuracy> out = new LinkedHashMap<>();
        keys.forEach(k -> out.put(k, accuracy(0, 0)));
        jdbc.sql("SELECT " + column + " AS k, count(*) AS n, count(*) FILTER (WHERE correct) AS ok "
                + "FROM tone_drill_attempts WHERE user_id = :u AND drill_type IN (:types) GROUP BY " + column)
            .param("u", userId).param("types", types)
            .query(rs -> {
                out.put(rs.getString("k"), accuracy(rs.getInt("n"), rs.getInt("ok")));
            });
        return out;
    }

    static Accuracy accuracy(int answers, int correct) {
        return new Accuracy(answers, correct, answers == 0 ? null : (int) Math.round(100.0 * correct / answers));
    }

    @Transactional(readOnly = true)
    public ToneStats stats(UUID userId) {
        List<String> allTypes = java.util.Arrays.stream(DrillType.values()).map(Enum::name).toList();
        Map<String, Accuracy> byType = grouped(userId, "drill_type", allTypes, allTypes);
        int answers = byType.values().stream().mapToInt(Accuracy::answers).sum();
        int correct = byType.values().stream().mapToInt(Accuracy::correct).sum();
        Map<String, Accuracy> byTone = grouped(userId, "expected", List.of("TONE_ID", "MINIMAL_PAIR"),
            List.of("1", "2", "3", "4"));
        Map<String, Accuracy> byPair = grouped(userId, "expected", List.of("TONE_PAIR"), PAIR_PATTERNS);

        List<Boolean> recent = jdbc.sql("""
                SELECT correct FROM tone_drill_attempts WHERE user_id = :u AND drill_type = 'MINIMAL_PAIR'
                ORDER BY created_at DESC, id LIMIT :n""")
            .param("u", userId).param("n", MILESTONE_WINDOW).query(Boolean.class).list();
        int recentOk = (int) recent.stream().filter(Boolean::booleanValue).count();
        Integer recentPct = recent.isEmpty() ? null : (int) Math.round(100.0 * recentOk / recent.size());
        Milestone milestone = new Milestone(recent.size() >= MILESTONE_MIN_ANSWERS && recentPct >= MILESTONE_PERCENT,
            recentPct, recent.size(), MILESTONE_MIN_ANSWERS, MILESTONE_PERCENT);

        ToDoubleFunction<Map.Entry<String, Accuracy>> pct = e -> e.getValue().percent();
        List<String> weak = byTone.entrySet().stream()
            .filter(e -> e.getValue().answers() >= 5 && e.getValue().percent() < 70)
            .sorted(java.util.Comparator.comparingDouble(pct)).map(Map.Entry::getKey).toList();

        return new ToneStats(accuracy(answers, correct), byType, byTone, confusion(userId), byPair, milestone, weak,
            activity.day(userId).dateOf(activity.now()));
    }

    static DrillType parseType(String raw) {
        try {
            return DrillType.valueOf(raw.toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, "Unknown drill type");
        }
    }
}
