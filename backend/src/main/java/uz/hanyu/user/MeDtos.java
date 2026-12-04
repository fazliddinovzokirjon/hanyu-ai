package uz.hanyu.user;

import com.fasterxml.jackson.annotation.JsonFormat;
import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalTime;
import java.util.Set;
import java.util.UUID;
import uz.hanyu.common.validation.ValidTimezone;

/** Request/response bodies for {@code /api/v1/me}. */
public final class MeDtos {

    private MeDtos() {
    }

    public record MeResponse(UUID id, String email, String role, Instant createdAt,
                             ProfileDto profile, SettingsDto settings, DailyGoalDto dailyGoal) {
    }

    public record LevelDto(String code, String titleUz) {
    }

    public record ProfileDto(String displayName, String interfaceLanguage, String timezone,
                             LearningGoal learningGoal, LevelDto currentLevel) {
    }

    public record UpdateProfileRequest(
        @NotBlank @Size(max = 60) String displayName,
        @NotBlank @Pattern(regexp = "uz", message = "Unsupported interface language") String interfaceLanguage,
        @NotBlank @ValidTimezone String timezone,
        @NotNull LearningGoal learningGoal) {

        public UpdateProfileRequest {
            displayName = displayName == null ? null : displayName.trim();
        }
    }

    public record SettingsDto(UserSettings.Theme theme, BigDecimal audioSpeed, boolean showPinyin,
                              boolean remindersEnabled, @JsonFormat(pattern = "HH:mm") LocalTime reminderTime,
                              Set<DayOfWeek> reminderDays) {
    }

    public record UpdateSettingsRequest(
        @NotNull UserSettings.Theme theme,
        @NotNull @DecimalMin("0.50") @DecimalMax("1.25") @Digits(integer = 1, fraction = 2) BigDecimal audioSpeed,
        @NotNull Boolean showPinyin,
        @NotNull Boolean remindersEnabled,
        @NotNull @JsonFormat(pattern = "HH:mm") LocalTime reminderTime,
        @NotNull @Size(max = 7) Set<@NotNull DayOfWeek> reminderDays) {

        /** Reminders can only be switched on together with at least one weekday. */
        @JsonIgnore
        @AssertTrue(message = "Reminders need at least one day")
        public boolean isReminderDaysConsistent() {
            return !Boolean.TRUE.equals(remindersEnabled) || (reminderDays != null && !reminderDays.isEmpty());
        }
    }

    public record DailyGoalDto(int vocabularyMinutes, int pronunciationMinutes, int listeningMinutes,
                               int speakingMinutes, int conversationMinutes, int newWordsPerDay, int totalMinutes) {
    }

    public record UpdateDailyGoalRequest(
        @NotNull @Min(0) @Max(120) Integer vocabularyMinutes,
        @NotNull @Min(0) @Max(120) Integer pronunciationMinutes,
        @NotNull @Min(0) @Max(120) Integer listeningMinutes,
        @NotNull @Min(0) @Max(120) Integer speakingMinutes,
        @NotNull @Min(0) @Max(120) Integer conversationMinutes,
        @NotNull @Min(0) @Max(50) Integer newWordsPerDay) {

        public static final int MIN_TOTAL = 5;
        public static final int MAX_TOTAL = 300;

        @JsonIgnore
        @AssertTrue(message = "Total daily minutes must be between 5 and 300")
        public boolean isTotalInRange() {
            if (vocabularyMinutes == null || pronunciationMinutes == null || listeningMinutes == null
                || speakingMinutes == null || conversationMinutes == null) {
                return true; // reported by @NotNull
            }
            int total = vocabularyMinutes + pronunciationMinutes + listeningMinutes + speakingMinutes + conversationMinutes;
            return total >= MIN_TOTAL && total <= MAX_TOTAL;
        }
    }
}
