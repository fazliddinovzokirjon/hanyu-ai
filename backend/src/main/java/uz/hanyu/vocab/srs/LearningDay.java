package uz.hanyu.vocab.srs;

import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;

/**
 * A learner's "day" in their own time zone. Days start at {@code startHour} local time (default 04:00,
 * like Anki) so that a session just after midnight still counts for the evening before.
 * All boundaries are computed with java.time zone rules, so DST days are 23 or 25 hours long and
 * a learner in Tashkent and one in Los Angeles get their own, correct "today".
 */
public record LearningDay(ZoneId zone, int startHour) {

    public LearningDay {
        if (startHour < 0 || startHour > 12) throw new IllegalArgumentException("startHour must be 0–12");
    }

    public static LearningDay of(String timezone, int startHour) {
        ZoneId zone;
        try {
            zone = ZoneId.of(timezone);
        } catch (DateTimeException | NullPointerException e) {
            zone = ZoneId.of("Asia/Tashkent");
        }
        return new LearningDay(zone, startHour);
    }

    /**
     * The learning date an instant belongs to. Uses wall-clock local time: subtracting elapsed hours
     * (ZonedDateTime.minusHours) would put 03:30 on a fall-back night into the wrong day.
     */
    public LocalDate dateOf(Instant instant) {
        return instant.atZone(zone).toLocalDateTime().minusHours(startHour).toLocalDate();
    }

    /** First instant of a learning date (local {@code startHour}; DST gaps resolve forward). */
    public Instant start(LocalDate date) {
        return date.atTime(LocalTime.of(startHour, 0)).atZone(zone).toInstant();
    }

    /** First instant of the following learning date. */
    public Instant end(LocalDate date) {
        return start(date.plusDays(1));
    }
}
