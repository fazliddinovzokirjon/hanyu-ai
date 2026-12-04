package uz.hanyu.vocab;

import java.sql.Date;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import uz.hanyu.vocab.srs.LearningDay;

/**
 * The learner's local calendar and daily activity log. Every "today" in the app — new-word limit,
 * review queue, streak — is computed here from the profile time zone and the injectable clock.
 */
@Service
public class ActivityService {

    public enum Kind { REVIEW, NEW_WORD, EXERCISE_ANSWER, LESSON_COMPLETED }

    private final JdbcClient jdbc;
    private final Clock clock;
    private final SrsProperties props;

    public ActivityService(JdbcClient jdbc, Clock clock, SrsProperties props) {
        this.jdbc = jdbc;
        this.clock = clock;
        this.props = props;
    }

    public Instant now() {
        return clock.instant();
    }

    public String timezone(UUID userId) {
        return jdbc.sql("SELECT timezone FROM user_profiles WHERE user_id = :u").param("u", userId)
            .query(String.class).optional().orElse("Asia/Tashkent");
    }

    public LearningDay day(UUID userId) {
        return LearningDay.of(timezone(userId), props.dayStartHour());
    }

    /** Adds to today's activity row (creates it on the first activity of the local day). */
    @Transactional(propagation = Propagation.MANDATORY)
    public void record(UUID userId, Kind kind, int seconds) {
        LearningDay day = day(userId);
        Instant now = now();
        LocalDate date = day.dateOf(now);
        jdbc.sql("""
                INSERT INTO user_daily_activity (user_id, local_date, timezone, reviews, new_words, exercise_answers,
                                                 lessons_completed, active_seconds, first_activity_at, last_activity_at)
                VALUES (:u, :d, :tz, :r, :n, :e, :l, :s, :now, :now)
                ON CONFLICT (user_id, local_date) DO UPDATE SET
                    reviews = user_daily_activity.reviews + EXCLUDED.reviews,
                    new_words = user_daily_activity.new_words + EXCLUDED.new_words,
                    exercise_answers = user_daily_activity.exercise_answers + EXCLUDED.exercise_answers,
                    lessons_completed = user_daily_activity.lessons_completed + EXCLUDED.lessons_completed,
                    active_seconds = user_daily_activity.active_seconds + EXCLUDED.active_seconds,
                    last_activity_at = EXCLUDED.last_activity_at""")
            .param("u", userId).param("d", Date.valueOf(date)).param("tz", day.zone().getId())
            .param("r", kind == Kind.REVIEW || kind == Kind.NEW_WORD ? 1 : 0)
            .param("n", kind == Kind.NEW_WORD ? 1 : 0)
            .param("e", kind == Kind.EXERCISE_ANSWER ? 1 : 0)
            .param("l", kind == Kind.LESSON_COMPLETED ? 1 : 0)
            .param("s", Math.max(0, seconds))
            .param("now", Timestamp.from(now))
            .update();
    }
}
