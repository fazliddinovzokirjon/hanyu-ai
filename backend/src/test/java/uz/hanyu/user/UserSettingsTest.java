package uz.hanyu.user;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.DayOfWeek;
import java.util.EnumSet;
import org.junit.jupiter.api.Test;

class UserSettingsTest {

    @Test
    void reminderDayMaskRoundTrips() {
        assertThat(UserSettings.toMask(EnumSet.allOf(DayOfWeek.class))).isEqualTo((short) 127);
        assertThat(UserSettings.toMask(EnumSet.noneOf(DayOfWeek.class))).isZero();
        assertThat(UserSettings.toMask(EnumSet.of(DayOfWeek.MONDAY, DayOfWeek.SUNDAY))).isEqualTo((short) (1 + 64));
        for (int mask = 0; mask <= 127; mask++) {
            assertThat(UserSettings.toMask(UserSettings.fromMask((short) mask))).isEqualTo((short) mask);
        }
    }
}
