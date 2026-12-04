package uz.hanyu.vocab;

import java.sql.Date;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import uz.hanyu.vocab.VocabDtos.DayActivity;
import uz.hanyu.vocab.VocabDtos.ForecastDay;
import uz.hanyu.vocab.VocabDtos.Retention;
import uz.hanyu.vocab.VocabDtos.Streak;
import uz.hanyu.vocab.VocabDtos.VocabStats;
import uz.hanyu.vocab.VocabDtos.WordProgress;
import uz.hanyu.vocab.srs.LearningDay;

/**
 * Vocabulary statistics from the user's own review log — nothing is estimated except the clearly labelled
 * "predicted" retention (FSRS retrievability). "True retention" is the share of reviews of mature
 * (Review-state) cards that were recalled (rated Hard, Good or Easy), the standard FSRS/Anki measure.
 */
@Service
@Transactional(readOnly = true)
public class VocabStatsService {

    private final JdbcClient jdbc;
    private final ActivityService activity;
    private final ReviewService reviews;
    private final SrsProperties props;

    public VocabStatsService(JdbcClient jdbc, ActivityService activity, ReviewService reviews, SrsProperties props) {
        this.jdbc = jdbc;
        this.activity = activity;
        this.reviews = reviews;
        this.props = props;
    }

    public VocabStats stats(UUID userId) {
        Instant now = activity.now();
        LearningDay day = activity.day(userId);
        LocalDate today = day.dateOf(now);
        Instant todayEnd = day.end(today);
        Instant tomorrowEnd = day.end(today.plusDays(1));

        int totalWords = jdbc.sql("SELECT count(*) FROM vocabulary").query(Integer.class).single();
        List<WordProgress> cards = reviews.progress(userId);
        int learning = (int) cards.stream().filter(c -> !"REVIEW".equals(c.state())).count();
        int review = cards.size() - learning;
        int mature = (int) cards.stream().filter(c -> "REVIEW".equals(c.state()) && c.stability() >= props.matureDays()).count();
        int difficult = (int) cards.stream().filter(WordProgress::difficult).count();
        int dueNow = (int) cards.stream().filter(c -> !"REVIEW".equals(c.state()) ? !c.dueAt().isAfter(now)
            : c.dueAt().isBefore(todayEnd)).count();
        int dueToday = (int) cards.stream().filter(c -> c.dueAt().isBefore(todayEnd)).count();
        int dueTomorrow = (int) cards.stream()
            .filter(c -> !c.dueAt().isBefore(todayEnd) && c.dueAt().isBefore(tomorrowEnd)).count();
        Integer predicted = review == 0 ? null : (int) Math.round(100 * cards.stream()
            .filter(c -> "REVIEW".equals(c.state())).mapToDouble(WordProgress::retrievability).average().orElse(0));

        int newPerDay = jdbc.sql("SELECT new_words_per_day FROM daily_goals WHERE user_id = :u").param("u", userId)
            .query(Integer.class).optional().orElse(10);
        record Today(int reviews, int newWords) {
        }
        Today t = jdbc.sql("""
                SELECT count(*) AS n, count(*) FILTER (WHERE state_before = 'NEW') AS fresh
                FROM vocabulary_reviews WHERE user_id = :u AND local_date = :d""")
            .param("u", userId).param("d", Date.valueOf(today))
            .query((rs, n) -> new Today(rs.getInt("n"), rs.getInt("fresh"))).single();

        Map<String, Integer> ratingCounts = new LinkedHashMap<>();
        for (String r : List.of("AGAIN", "HARD", "GOOD", "EASY")) ratingCounts.put(r, 0);
        jdbc.sql("SELECT rating, count(*) AS n FROM vocabulary_reviews WHERE user_id = :u GROUP BY rating")
            .param("u", userId)
            .query((rs, n) -> ratingCounts.put(List.of("AGAIN", "HARD", "GOOD", "EASY").get(rs.getInt("rating") - 1),
                rs.getInt("n")))
            .list();
        int totalReviews = ratingCounts.values().stream().mapToInt(Integer::intValue).sum();

        record Time(Integer avgSeconds, int sessionSeconds) {
        }
        Time time = jdbc.sql("""
                SELECT (SELECT round(avg(duration_ms) / 1000.0)::int FROM vocabulary_reviews
                        WHERE user_id = :u AND duration_ms IS NOT NULL) AS avg_s,
                       (SELECT coalesce(sum(active_seconds), 0) FROM vocabulary_learning_sessions WHERE user_id = :u) AS s""")
            .param("u", userId)
            .query((rs, n) -> new Time((Integer) rs.getObject("avg_s", Integer.class), rs.getInt("s"))).single();

        // Forecast: Review-state cards by the *local* learning date they fall due on.
        Map<LocalDate, Integer> due = new HashMap<>();
        for (WordProgress c : cards) {
            LocalDate d = day.dateOf(c.dueAt());
            due.merge(d.isBefore(today) ? today : d, 1, Integer::sum);
        }
        List<ForecastDay> forecast = new ArrayList<>();
        for (int i = 0; i < 7; i++) forecast.add(new ForecastDay(today.plusDays(i), due.getOrDefault(today.plusDays(i), 0)));

        return new VocabStats(today, day.zone().getId(), totalWords, totalWords - cards.size(), learning, review, mature,
            difficult, t.reviews(), t.newWords(), newPerDay, dueNow, dueToday, dueTomorrow,
            retention(userId, now.minusSeconds(7L * 86400)), retention(userId, now.minusSeconds(30L * 86400)), predicted,
            totalReviews, ratingCounts, time.avgSeconds(), time.sessionSeconds(), forecast,
            history(userId, today, 30), streak(userId, today));
    }

    private Retention retention(UUID userId, Instant since) {
        return jdbc.sql("""
                SELECT count(*) FILTER (WHERE rating >= 2) AS passed, count(*) AS total FROM vocabulary_reviews
                WHERE user_id = :u AND state_before = 'REVIEW' AND reviewed_at >= :since""")
            .param("u", userId).param("since", Timestamp.from(since))
            .query((rs, n) -> {
                int total = rs.getInt("total");
                int passed = rs.getInt("passed");
                return new Retention(total == 0 ? null : (int) Math.round(100.0 * passed / total), passed, total);
            })
            .single();
    }

    private Map<LocalDate, DayActivity> activityMap(UUID userId, LocalDate from, LocalDate to) {
        Map<LocalDate, DayActivity> out = new HashMap<>();
        jdbc.sql("""
                SELECT local_date, reviews, new_words, (reviews + exercise_answers + lessons_completed) > 0 AS active
                FROM user_daily_activity WHERE user_id = :u AND local_date BETWEEN :f AND :t""")
            .param("u", userId).param("f", Date.valueOf(from)).param("t", Date.valueOf(to))
            .query((rs, n) -> out.put(rs.getDate("local_date").toLocalDate(),
                new DayActivity(rs.getDate("local_date").toLocalDate(), rs.getBoolean("active"), rs.getInt("reviews"),
                    rs.getInt("new_words"))))
            .list();
        return out;
    }

    private List<DayActivity> history(UUID userId, LocalDate today, int days) {
        Map<LocalDate, DayActivity> map = activityMap(userId, today.minusDays(days - 1L), today);
        List<DayActivity> out = new ArrayList<>();
        for (int i = days - 1; i >= 0; i--) {
            LocalDate d = today.minusDays(i);
            out.add(map.getOrDefault(d, new DayActivity(d, false, 0, 0)));
        }
        return out;
    }

    /**
     * A day counts when the learner reviewed words or worked on a lesson. The current streak stays alive
     * until the end of today: if today is not active yet, it is counted up to yesterday.
     */
    public Streak streak(UUID userId, LocalDate today) {
        List<LocalDate> active = jdbc.sql("""
                SELECT local_date FROM user_daily_activity
                WHERE user_id = :u AND (reviews + exercise_answers + lessons_completed) > 0 AND local_date <= :t
                ORDER BY local_date DESC""")
            .param("u", userId).param("t", Date.valueOf(today))
            .query((rs, n) -> rs.getDate(1).toLocalDate()).list();
        boolean activeToday = !active.isEmpty() && active.get(0).equals(today);
        int current = 0;
        LocalDate expect = activeToday ? today : today.minusDays(1);
        for (LocalDate d : active) {
            if (d.equals(expect)) {
                current++;
                expect = expect.minusDays(1);
            } else if (d.isBefore(expect)) {
                break;
            }
        }
        int longest = 0;
        int run = 0;
        LocalDate prev = null;
        for (LocalDate d : active) {
            run = prev != null && d.equals(prev.minusDays(1)) ? run + 1 : 1;
            longest = Math.max(longest, run);
            prev = d;
        }
        return new Streak(current, longest, activeToday, history(userId, today, 7));
    }

    public Streak streak(UUID userId) {
        return streak(userId, activity.day(userId).dateOf(activity.now()));
    }
}
