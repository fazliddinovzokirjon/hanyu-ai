package uz.hanyu.user;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalTime;
import java.util.EnumSet;
import java.util.Set;
import java.util.UUID;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

@Entity
@Table(name = "user_settings")
public class UserSettings {

    public enum Theme { SYSTEM, LIGHT, DARK }

    @Id
    @Column(name = "user_id")
    private UUID userId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 8)
    private Theme theme = Theme.SYSTEM;

    @Column(name = "audio_speed", nullable = false, precision = 3, scale = 2)
    private BigDecimal audioSpeed = new BigDecimal("1.00");

    @Column(name = "show_pinyin", nullable = false)
    private boolean showPinyin = true;

    @Column(name = "reminders_enabled", nullable = false)
    private boolean remindersEnabled = false;

    @Column(name = "reminder_time", nullable = false)
    private LocalTime reminderTime = LocalTime.of(19, 0);

    @Column(name = "reminder_days", nullable = false)
    private short reminderDays = 127;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected UserSettings() {
    }

    public UserSettings(UUID userId) {
        this.userId = userId;
    }

    public void update(Theme theme, BigDecimal audioSpeed, boolean showPinyin,
                       boolean remindersEnabled, LocalTime reminderTime, Set<DayOfWeek> reminderDays) {
        this.theme = theme;
        this.audioSpeed = audioSpeed;
        this.showPinyin = showPinyin;
        this.remindersEnabled = remindersEnabled;
        this.reminderTime = reminderTime;
        this.reminderDays = toMask(reminderDays);
    }

    /** Monday = bit 0 … Sunday = bit 6. */
    static short toMask(Set<DayOfWeek> days) {
        int mask = 0;
        for (DayOfWeek d : days) {
            mask |= 1 << (d.getValue() - 1);
        }
        return (short) mask;
    }

    static Set<DayOfWeek> fromMask(short mask) {
        EnumSet<DayOfWeek> days = EnumSet.noneOf(DayOfWeek.class);
        for (DayOfWeek d : DayOfWeek.values()) {
            if ((mask & (1 << (d.getValue() - 1))) != 0) {
                days.add(d);
            }
        }
        return days;
    }

    public UUID getUserId() { return userId; }
    public Theme getTheme() { return theme; }
    public BigDecimal getAudioSpeed() { return audioSpeed; }
    public boolean isShowPinyin() { return showPinyin; }
    public boolean isRemindersEnabled() { return remindersEnabled; }
    public LocalTime getReminderTime() { return reminderTime; }
    public Set<DayOfWeek> getReminderDays() { return fromMask(reminderDays); }
}
