package uz.hanyu.vocab.srs;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;

class LearningDayTest {

    @Test
    void sameInstantIsADifferentDayAroundTheWorld() {
        Instant t = Instant.parse("2026-12-04T20:30:00Z");
        // 01:30 on the 5th in Tashkent: before 04:00, so still the learning day of the 4th.
        assertThat(LearningDay.of("Asia/Tashkent", 4).dateOf(t)).isEqualTo(LocalDate.parse("2026-12-04"));
        // With a midnight boundary it is already the 5th.
        assertThat(LearningDay.of("Asia/Tashkent", 0).dateOf(t)).isEqualTo(LocalDate.parse("2026-12-05"));
        // 12:30 on the 4th in Los Angeles.
        assertThat(LearningDay.of("America/Los_Angeles", 4).dateOf(t)).isEqualTo(LocalDate.parse("2026-12-04"));
    }

    @Test
    void dayStartsAtFourInTheMorningLocalTime() {
        LearningDay tashkent = LearningDay.of("Asia/Tashkent", 4); // UTC+5, no DST
        assertThat(tashkent.dateOf(Instant.parse("2026-12-04T22:59:00Z"))).isEqualTo(LocalDate.parse("2026-12-04")); // 03:59
        assertThat(tashkent.dateOf(Instant.parse("2026-12-04T23:00:00Z"))).isEqualTo(LocalDate.parse("2026-12-05")); // 04:00
        assertThat(tashkent.start(LocalDate.parse("2026-12-05"))).isEqualTo(Instant.parse("2026-12-04T23:00:00Z"));
    }

    @Test
    void extremeOffsetsGetTheirOwnDate() {
        Instant t = Instant.parse("2026-12-04T16:00:00Z");
        assertThat(LearningDay.of("Pacific/Kiritimati", 4).dateOf(t)).isEqualTo(LocalDate.parse("2026-12-05")); // UTC+14: 06:00 on the 5th
        assertThat(LearningDay.of("Pacific/Pago_Pago", 4).dateOf(t)).isEqualTo(LocalDate.parse("2026-12-04"));  // UTC-11: 05:00 on the 4th
        // 02:00 on the 5th in Kiritimati is still the learning day of the 4th.
        assertThat(LearningDay.of("Pacific/Kiritimati", 4).dateOf(Instant.parse("2026-12-04T12:00:00Z"))).isEqualTo(LocalDate.parse("2026-12-04"));
    }

    @Test
    void daylightSavingDaysAreTwentyThreeOrTwentyFiveHours() {
        LearningDay ny = LearningDay.of("America/New_York", 4);
        // Clocks change at 02:00 on 8 March / 1 November 2026, i.e. inside the learning day that started
        // at 04:00 the morning before.
        LocalDate springForward = LocalDate.parse("2026-03-07");
        LocalDate fallBack = LocalDate.parse("2026-10-31");
        assertThat(Duration.between(ny.start(springForward), ny.end(springForward))).isEqualTo(Duration.ofHours(23));
        assertThat(Duration.between(ny.start(fallBack), ny.end(fallBack))).isEqualTo(Duration.ofHours(25));
        // Every instant of the long day maps back to it.
        for (Instant i = ny.start(fallBack); i.isBefore(ny.end(fallBack)); i = i.plus(Duration.ofMinutes(30))) {
            assertThat(ny.dateOf(i)).isEqualTo(fallBack);
        }
    }

    @Test
    void invalidZoneFallsBackToTashkent() {
        assertThat(LearningDay.of("Mars/Olympus", 4).zone().getId()).isEqualTo("Asia/Tashkent");
    }
}
