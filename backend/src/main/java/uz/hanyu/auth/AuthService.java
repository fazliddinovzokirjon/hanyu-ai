package uz.hanyu.auth;

import java.time.Clock;
import java.time.Instant;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import uz.hanyu.auth.AuthDtos.ChangePasswordRequest;
import uz.hanyu.auth.AuthDtos.LoginRequest;
import uz.hanyu.auth.AuthDtos.RegisterRequest;
import uz.hanyu.common.ApiException;
import uz.hanyu.common.ErrorCode;
import uz.hanyu.content.LearningLevelRepository;
import uz.hanyu.ratelimit.RateLimitExceededException;
import uz.hanyu.ratelimit.RateLimitProperties;
import uz.hanyu.ratelimit.RateLimiter;
import uz.hanyu.user.DailyGoal;
import uz.hanyu.user.DailyGoalRepository;
import uz.hanyu.user.LearningGoal;
import uz.hanyu.user.MeService;
import uz.hanyu.user.User;
import uz.hanyu.user.UserProfile;
import uz.hanyu.user.UserProfileRepository;
import uz.hanyu.user.UserRepository;
import uz.hanyu.user.UserSettings;
import uz.hanyu.user.UserSettingsRepository;

/** Registration, login, token refresh, logout and password change. */
@Service
public class AuthService {

    private static final Logger log = LoggerFactory.getLogger(AuthService.class);
    public static final String DEFAULT_TIMEZONE = "Asia/Tashkent";
    public static final String STARTING_LEVEL = "A0";

    /** Session returned to the controller: tokens plus the raw refresh token for the cookie. */
    public record Session(UUID userId, AccessTokenService.AccessToken accessToken, String refreshToken) {
    }

    private final UserRepository users;
    private final UserProfileRepository profiles;
    private final UserSettingsRepository settings;
    private final DailyGoalRepository goals;
    private final LearningLevelRepository levels;
    private final PasswordEncoder passwordEncoder;
    private final AccessTokenService accessTokens;
    private final RefreshTokenService refreshTokens;
    private final RateLimiter rateLimiter;
    private final RateLimitProperties rateLimits;
    private final Clock clock;
    private final String dummyHash;

    public AuthService(UserRepository users, UserProfileRepository profiles, UserSettingsRepository settings,
                       DailyGoalRepository goals, LearningLevelRepository levels, PasswordEncoder passwordEncoder,
                       AccessTokenService accessTokens, RefreshTokenService refreshTokens,
                       RateLimiter rateLimiter, RateLimitProperties rateLimits, Clock clock) {
        this.users = users;
        this.profiles = profiles;
        this.settings = settings;
        this.goals = goals;
        this.levels = levels;
        this.passwordEncoder = passwordEncoder;
        this.accessTokens = accessTokens;
        this.refreshTokens = refreshTokens;
        this.rateLimiter = rateLimiter;
        this.rateLimits = rateLimits;
        this.clock = clock;
        // Used to spend the same BCrypt time for unknown e-mails (prevents user enumeration by timing).
        this.dummyHash = passwordEncoder.encode(UUID.randomUUID().toString());
    }

    @Transactional
    public Session register(RegisterRequest req, String userAgent) {
        String email = User.normalizeEmail(req.email());
        if (users.existsByEmail(email)) {
            throw emailTaken();
        }
        Instant now = clock.instant();
        User user;
        try {
            user = users.saveAndFlush(new User(email, passwordEncoder.encode(req.password()), now));
        } catch (DataIntegrityViolationException e) {
            throw emailTaken(); // concurrent registration with the same e-mail
        }
        UUID id = user.getId();
        String timezone = req.timezone() != null ? req.timezone() : DEFAULT_TIMEZONE;
        LearningGoal goal = req.learningGoal() != null ? req.learningGoal() : LearningGoal.LIVE_IN_CHINA;
        profiles.save(new UserProfile(id, req.displayName().trim(), timezone, goal, levels.getReferenceById(STARTING_LEVEL)));
        settings.save(new UserSettings(id));
        goals.save(new DailyGoal(id));
        user.recordLogin(now);
        log.info("Registered user {}", id);
        return newSession(user, userAgent);
    }

    @Transactional
    public Session login(LoginRequest req, String userAgent) {
        String email = User.normalizeEmail(req.email());
        RateLimiter.Decision perAccount = rateLimiter.tryConsume("login-email", rateLimits.loginPerEmail(), email);
        if (!perAccount.allowed()) {
            throw new RateLimitExceededException(perAccount.retryAfterSeconds());
        }
        User user = users.findByEmail(email).orElse(null);
        if (user == null) {
            passwordEncoder.matches(req.password(), dummyHash);
            throw invalidCredentials();
        }
        if (!passwordEncoder.matches(req.password(), user.getPasswordHash())) {
            throw invalidCredentials();
        }
        if (!user.isEnabled()) {
            throw new ApiException(HttpStatus.FORBIDDEN, ErrorCode.ACCOUNT_DISABLED, "Account disabled");
        }
        user.recordLogin(clock.instant());
        return newSession(user, userAgent);
    }

    /** Not transactional itself: the rotation commits even when we reject (reuse detection). */
    public Session refresh(String rawRefreshToken, String userAgent) {
        RefreshTokenService.Rotation rotation = refreshTokens.rotate(rawRefreshToken, userAgent);
        if (rotation instanceof RefreshTokenService.Rotation.Success ok) {
            User user = users.findById(ok.userId()).filter(User::isEnabled).orElse(null);
            if (user == null) {
                refreshTokens.revokeAll(ok.userId(), RefreshToken.RevokeReason.LOGOUT_ALL);
                throw invalidRefresh();
            }
            return new Session(user.getId(), accessTokens.issue(user), ok.next().rawToken());
        }
        if (rotation instanceof RefreshTokenService.Rotation.Conflict) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.REFRESH_CONFLICT, "Refresh token was just rotated");
        }
        throw invalidRefresh();
    }

    public void logout(String rawRefreshToken) {
        refreshTokens.revoke(rawRefreshToken, RefreshToken.RevokeReason.LOGOUT);
    }

    public void logoutAll(UUID userId) {
        int n = refreshTokens.revokeAll(userId, RefreshToken.RevokeReason.LOGOUT_ALL);
        log.info("User {} signed out of all devices ({} session(s))", userId, n);
    }

    /** Changes the password, ends every other session and starts a fresh one for this device. */
    @Transactional
    public Session changePassword(UUID userId, ChangePasswordRequest req, String userAgent) {
        User user = users.findById(userId)
            .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHORIZED, "User no longer exists"));
        if (!passwordEncoder.matches(req.currentPassword(), user.getPasswordHash())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.WRONG_CURRENT_PASSWORD, "Current password is wrong");
        }
        user.changePassword(passwordEncoder.encode(req.newPassword()), clock.instant());
        refreshTokens.revokeAll(userId, RefreshToken.RevokeReason.PASSWORD_CHANGED);
        log.info("User {} changed password; all refresh tokens revoked", userId);
        return newSession(user, userAgent);
    }

    private Session newSession(User user, String userAgent) {
        RefreshTokenService.Issued refresh = refreshTokens.issue(user.getId(), null, userAgent);
        return new Session(user.getId(), accessTokens.issue(user), refresh.rawToken());
    }

    private static ApiException emailTaken() {
        return new ApiException(HttpStatus.CONFLICT, ErrorCode.EMAIL_TAKEN, "E-mail already registered");
    }

    private static ApiException invalidCredentials() {
        return new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.INVALID_CREDENTIALS, "Invalid e-mail or password");
    }

    private static ApiException invalidRefresh() {
        return new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.INVALID_REFRESH_TOKEN, "Invalid refresh token");
    }
}
