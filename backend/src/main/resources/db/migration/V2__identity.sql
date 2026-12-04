-- HanYu AI — V2: identity, sessions, profile, settings, daily goal
-- See docs/DATABASE_DESIGN.md §1

CREATE TABLE users (
    id                  UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    email               VARCHAR(254) NOT NULL,
    password_hash       VARCHAR(100) NOT NULL,
    role                VARCHAR(16)  NOT NULL DEFAULT 'USER',
    enabled             BOOLEAN      NOT NULL DEFAULT TRUE,
    last_login_at       TIMESTAMPTZ,
    password_changed_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ck_users_role CHECK (role IN ('USER', 'ADMIN')),
    -- The application always stores e-mail trimmed and lower-cased; enforce it.
    CONSTRAINT ck_users_email_normalized CHECK (email = lower(btrim(email)) AND position('@' IN email) > 1)
);
CREATE UNIQUE INDEX uq_users_email ON users (email);

-- Opaque refresh tokens; only a SHA-256 hash is stored. Tokens are rotated on every use and
-- grouped in a family so that reuse of an already-rotated token revokes the whole family.
CREATE TABLE refresh_tokens (
    id             UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id        UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    family_id      UUID         NOT NULL,
    token_hash     VARCHAR(64)  NOT NULL,
    expires_at     TIMESTAMPTZ  NOT NULL,
    revoked_at     TIMESTAMPTZ,
    revoked_reason VARCHAR(24),
    replaced_by    UUID         REFERENCES refresh_tokens (id) ON DELETE SET NULL,
    user_agent     VARCHAR(255),
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT uq_refresh_tokens_hash UNIQUE (token_hash),
    CONSTRAINT ck_refresh_tokens_reason CHECK (
        revoked_reason IS NULL OR revoked_reason IN ('ROTATED', 'LOGOUT', 'LOGOUT_ALL', 'REUSE_DETECTED', 'PASSWORD_CHANGED')),
    CONSTRAINT ck_refresh_tokens_revocation CHECK ((revoked_at IS NULL) = (revoked_reason IS NULL))
);
CREATE INDEX ix_refresh_tokens_user ON refresh_tokens (user_id);
CREATE INDEX ix_refresh_tokens_family ON refresh_tokens (family_id);
CREATE INDEX ix_refresh_tokens_expires ON refresh_tokens (expires_at);

CREATE TABLE user_profiles (
    user_id            UUID         PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    display_name       VARCHAR(60)  NOT NULL,
    interface_language VARCHAR(8)   NOT NULL DEFAULT 'uz',
    timezone           VARCHAR(64)  NOT NULL DEFAULT 'Asia/Tashkent',
    learning_goal      VARCHAR(24)  NOT NULL DEFAULT 'LIVE_IN_CHINA',
    current_level_code VARCHAR(8)   NOT NULL DEFAULT 'A0' REFERENCES learning_levels (code),
    created_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ck_user_profiles_display_name CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 60),
    -- Only Uzbek is implemented as an interface language today; extend the list when a
    -- translation actually ships.
    CONSTRAINT ck_user_profiles_language CHECK (interface_language IN ('uz')),
    CONSTRAINT ck_user_profiles_goal CHECK (
        learning_goal IN ('LIVE_IN_CHINA', 'TRAVEL', 'WORK', 'STUDY', 'CONVERSATION', 'HSK_EXAM'))
);
CREATE INDEX ix_user_profiles_level ON user_profiles (current_level_code);

CREATE TABLE user_settings (
    user_id           UUID         PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    theme             VARCHAR(8)   NOT NULL DEFAULT 'SYSTEM',
    audio_speed       NUMERIC(3,2) NOT NULL DEFAULT 1.00,
    show_pinyin       BOOLEAN      NOT NULL DEFAULT TRUE,
    reminders_enabled BOOLEAN      NOT NULL DEFAULT FALSE,
    reminder_time     TIME         NOT NULL DEFAULT '19:00',
    -- Bitmask Monday=1 … Sunday=64; 127 = every day.
    reminder_days     SMALLINT     NOT NULL DEFAULT 127,
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ck_user_settings_theme CHECK (theme IN ('SYSTEM', 'LIGHT', 'DARK')),
    CONSTRAINT ck_user_settings_audio_speed CHECK (audio_speed BETWEEN 0.50 AND 1.25),
    CONSTRAINT ck_user_settings_reminder_days CHECK (reminder_days BETWEEN 0 AND 127),
    CONSTRAINT ck_user_settings_reminders_need_days CHECK (NOT reminders_enabled OR reminder_days > 0)
);

CREATE TABLE daily_goals (
    user_id               UUID        PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    vocabulary_minutes    SMALLINT    NOT NULL DEFAULT 10,
    pronunciation_minutes SMALLINT    NOT NULL DEFAULT 10,
    listening_minutes     SMALLINT    NOT NULL DEFAULT 10,
    speaking_minutes      SMALLINT    NOT NULL DEFAULT 10,
    conversation_minutes  SMALLINT    NOT NULL DEFAULT 10,
    new_words_per_day     SMALLINT    NOT NULL DEFAULT 10,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_daily_goals_minutes CHECK (
        vocabulary_minutes BETWEEN 0 AND 120 AND pronunciation_minutes BETWEEN 0 AND 120
        AND listening_minutes BETWEEN 0 AND 120 AND speaking_minutes BETWEEN 0 AND 120
        AND conversation_minutes BETWEEN 0 AND 120),
    CONSTRAINT ck_daily_goals_total CHECK (
        vocabulary_minutes + pronunciation_minutes + listening_minutes + speaking_minutes + conversation_minutes
            BETWEEN 5 AND 300),
    CONSTRAINT ck_daily_goals_new_words CHECK (new_words_per_day BETWEEN 0 AND 50)
);
