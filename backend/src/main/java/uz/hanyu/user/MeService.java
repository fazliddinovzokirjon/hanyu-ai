package uz.hanyu.user;

import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import uz.hanyu.common.ApiException;
import uz.hanyu.common.ErrorCode;
import uz.hanyu.user.MeDtos.DailyGoalDto;
import uz.hanyu.user.MeDtos.LevelDto;
import uz.hanyu.user.MeDtos.MeResponse;
import uz.hanyu.user.MeDtos.ProfileDto;
import uz.hanyu.user.MeDtos.SettingsDto;

/** Reads and updates the signed-in user's own profile, settings and daily goal. */
@Service
@Transactional
public class MeService {

    private final UserRepository users;
    private final UserProfileRepository profiles;
    private final UserSettingsRepository settings;
    private final DailyGoalRepository goals;

    public MeService(UserRepository users, UserProfileRepository profiles,
                     UserSettingsRepository settings, DailyGoalRepository goals) {
        this.users = users;
        this.profiles = profiles;
        this.settings = settings;
        this.goals = goals;
    }

    @Transactional(readOnly = true)
    public MeResponse getMe(UUID userId) {
        User user = users.findById(userId).orElseThrow(MeService::unknownUser);
        return toResponse(user, profile(userId), settings(userId), goal(userId));
    }

    public MeResponse updateProfile(UUID userId, MeDtos.UpdateProfileRequest req) {
        UserProfile p = profile(userId);
        p.update(req.displayName().trim(), req.interfaceLanguage(), req.timezone(), req.learningGoal());
        return getMeAfterWrite(userId);
    }

    public MeResponse updateSettings(UUID userId, MeDtos.UpdateSettingsRequest req) {
        UserSettings s = settings(userId);
        s.update(req.theme(), req.audioSpeed(), req.showPinyin(), req.remindersEnabled(),
            req.reminderTime().withSecond(0).withNano(0), req.reminderDays());
        return getMeAfterWrite(userId);
    }

    public MeResponse updateDailyGoal(UUID userId, MeDtos.UpdateDailyGoalRequest req) {
        DailyGoal g = goal(userId);
        g.update(req.vocabularyMinutes(), req.pronunciationMinutes(), req.listeningMinutes(),
            req.speakingMinutes(), req.conversationMinutes(), req.newWordsPerDay());
        return getMeAfterWrite(userId);
    }

    private MeResponse getMeAfterWrite(UUID userId) {
        users.flush();
        User user = users.findById(userId).orElseThrow(MeService::unknownUser);
        return toResponse(user, profile(userId), settings(userId), goal(userId));
    }

    private UserProfile profile(UUID userId) {
        return profiles.findWithLevelByUserId(userId).orElseThrow(MeService::unknownUser);
    }

    private UserSettings settings(UUID userId) {
        return settings.findById(userId).orElseThrow(MeService::unknownUser);
    }

    private DailyGoal goal(UUID userId) {
        return goals.findById(userId).orElseThrow(MeService::unknownUser);
    }

    /** A valid token for a user that no longer exists is treated as unauthenticated. */
    private static ApiException unknownUser() {
        return new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHORIZED, "User no longer exists");
    }

    static MeResponse toResponse(User u, UserProfile p, UserSettings s, DailyGoal g) {
        return new MeResponse(
            u.getId(), u.getEmail(), u.getRole().name(), u.getCreatedAt(),
            new ProfileDto(p.getDisplayName(), p.getInterfaceLanguage(), p.getTimezone(), p.getLearningGoal(),
                new LevelDto(p.getCurrentLevel().getCode(), p.getCurrentLevel().getTitleUz())),
            new SettingsDto(s.getTheme(), s.getAudioSpeed(), s.isShowPinyin(), s.isRemindersEnabled(),
                s.getReminderTime(), s.getReminderDays()),
            new DailyGoalDto(g.getVocabularyMinutes(), g.getPronunciationMinutes(), g.getListeningMinutes(),
                g.getSpeakingMinutes(), g.getConversationMinutes(), g.getNewWordsPerDay(), g.totalMinutes()));
    }
}
