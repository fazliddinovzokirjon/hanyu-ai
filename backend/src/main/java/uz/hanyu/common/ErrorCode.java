package uz.hanyu.common;

/**
 * Stable machine-readable error codes. The frontend maps these to Uzbek messages;
 * never rename an existing value.
 */
public enum ErrorCode {
    VALIDATION_FAILED,
    BAD_REQUEST,
    UNAUTHORIZED,
    FORBIDDEN,
    NOT_FOUND,
    METHOD_NOT_ALLOWED,
    CONFLICT,
    RATE_LIMITED,
    SERVICE_UNAVAILABLE,
    INTERNAL_ERROR,
    // Phase 2 — authentication & account
    EMAIL_TAKEN,
    INVALID_CREDENTIALS,
    ACCOUNT_DISABLED,
    INVALID_REFRESH_TOKEN,
    REFRESH_CONFLICT,
    WRONG_CURRENT_PASSWORD,
    // Phase 3 — lessons and exercises
    LESSON_LOCKED,
    ATTEMPT_CLOSED,
    ALREADY_ANSWERED,
    INVALID_ANSWER,
    ASSESSMENT_INCOMPLETE,
    ATTEMPT_NOT_COMPLETED,
    // Phase 4 — vocabulary and spaced repetition
    SESSION_CLOSED,
    WORD_NOT_STARTED,
    // Phase 5 — pronunciation and tone trainer
    DRILL_ITEM_INVALID,
    DRILL_ITEM_EXPIRED
}
