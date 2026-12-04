-- HanYu AI — V5: vocabulary mastery and spaced repetition (FSRS-6)
-- Adds categories and search to the existing vocabulary (no rows are duplicated or rewritten),
-- per-user scheduling state, an append-only review log, review sessions and a daily activity log
-- for streaks. Category assignments are seeded by V6 (generated from content/vocabulary.json).
-- See docs/DATABASE_DESIGN.md §4.

-- ---------------------------------------------------------------------------
-- Vocabulary: categories + accent-insensitive pinyin search
-- ---------------------------------------------------------------------------

CREATE TABLE vocabulary_categories (
    code     VARCHAR(32)  PRIMARY KEY,
    position SMALLINT     NOT NULL UNIQUE,
    title_uz VARCHAR(120) NOT NULL
);

ALTER TABLE vocabulary ADD COLUMN category_code VARCHAR(32) REFERENCES vocabulary_categories (code);
CREATE INDEX ix_vocabulary_category ON vocabulary (category_code);

-- "ni hao", "nihao", "nǐhǎo" all match 你好; ü may be typed as v.
ALTER TABLE vocabulary ADD COLUMN pinyin_search VARCHAR(160) GENERATED ALWAYS AS (
    translate(lower(replace(pinyin, ' ', '')), 'āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü', 'aaaaeeeeiiiioooouuuuvvvvv')
) STORED;
CREATE INDEX ix_vocabulary_pinyin_search ON vocabulary (pinyin_search);

-- ---------------------------------------------------------------------------
-- UserVocabularyProgress: one FSRS card per user and word
-- ---------------------------------------------------------------------------

CREATE TABLE user_vocabulary_progress (
    user_id               UUID             NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    vocabulary_id         UUID             NOT NULL REFERENCES vocabulary (id),
    state                 VARCHAR(16)      NOT NULL,
    step                  SMALLINT,
    stability             DOUBLE PRECISION NOT NULL,
    difficulty            DOUBLE PRECISION NOT NULL,
    due_at                TIMESTAMPTZ      NOT NULL,
    last_review_at        TIMESTAMPTZ      NOT NULL,
    reps                  INTEGER          NOT NULL DEFAULT 0,
    lapses                INTEGER          NOT NULL DEFAULT 0,
    introduced_at         TIMESTAMPTZ      NOT NULL,
    introduced_local_date DATE             NOT NULL,
    flagged_difficult     BOOLEAN          NOT NULL DEFAULT FALSE,
    created_at            TIMESTAMPTZ      NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ      NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, vocabulary_id),
    CONSTRAINT ck_uvp_state CHECK (state IN ('LEARNING', 'REVIEW', 'RELEARNING')),
    CONSTRAINT ck_uvp_step CHECK ((state = 'REVIEW') = (step IS NULL) AND (step IS NULL OR step >= 0)),
    CONSTRAINT ck_uvp_stability CHECK (stability > 0),
    CONSTRAINT ck_uvp_difficulty CHECK (difficulty BETWEEN 1 AND 10),
    CONSTRAINT ck_uvp_counts CHECK (reps >= 1 AND lapses >= 0)
);
CREATE INDEX ix_uvp_user_due ON user_vocabulary_progress (user_id, due_at);
CREATE INDEX ix_uvp_user_introduced ON user_vocabulary_progress (user_id, introduced_local_date);
CREATE INDEX ix_uvp_vocabulary ON user_vocabulary_progress (vocabulary_id);

-- ---------------------------------------------------------------------------
-- VocabularyLearningSession
-- ---------------------------------------------------------------------------

CREATE TABLE vocabulary_learning_sessions (
    id             UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id        UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    mode           VARCHAR(16) NOT NULL,
    local_date     DATE        NOT NULL,
    timezone       VARCHAR(64) NOT NULL,
    started_at     TIMESTAMPTZ NOT NULL,
    ended_at       TIMESTAMPTZ,
    new_count      INTEGER     NOT NULL DEFAULT 0,
    review_count   INTEGER     NOT NULL DEFAULT 0,
    again_count    INTEGER     NOT NULL DEFAULT 0,
    hard_count     INTEGER     NOT NULL DEFAULT 0,
    good_count     INTEGER     NOT NULL DEFAULT 0,
    easy_count     INTEGER     NOT NULL DEFAULT 0,
    active_seconds INTEGER     NOT NULL DEFAULT 0,
    CONSTRAINT ck_vls_mode CHECK (mode IN ('DAILY', 'DIFFICULT', 'EXTRA')),
    CONSTRAINT ck_vls_counts CHECK (new_count >= 0 AND review_count >= 0 AND active_seconds >= 0),
    CONSTRAINT ck_vls_ended CHECK (ended_at IS NULL OR ended_at >= started_at)
);
CREATE INDEX ix_vls_user_started ON vocabulary_learning_sessions (user_id, started_at DESC);

-- ---------------------------------------------------------------------------
-- VocabularyReview: append-only log of every rating with the scheduler's inputs and outputs
-- ---------------------------------------------------------------------------

CREATE TABLE vocabulary_reviews (
    id                UUID             PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id           UUID             NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    vocabulary_id     UUID             NOT NULL REFERENCES vocabulary (id),
    session_id        UUID             REFERENCES vocabulary_learning_sessions (id) ON DELETE SET NULL,
    client_review_id  UUID             NOT NULL,
    rating            SMALLINT         NOT NULL,
    reviewed_at       TIMESTAMPTZ      NOT NULL,
    local_date        DATE             NOT NULL,
    state_before      VARCHAR(16)      NOT NULL,
    state_after       VARCHAR(16)      NOT NULL,
    stability_before  DOUBLE PRECISION,
    stability_after   DOUBLE PRECISION NOT NULL,
    difficulty_before DOUBLE PRECISION,
    difficulty_after  DOUBLE PRECISION NOT NULL,
    retrievability    DOUBLE PRECISION,
    elapsed_days      INTEGER,
    scheduled_seconds BIGINT           NOT NULL,
    due_before        TIMESTAMPTZ,
    due_after         TIMESTAMPTZ      NOT NULL,
    duration_ms       INTEGER,
    CONSTRAINT uq_vocabulary_reviews_client UNIQUE (user_id, client_review_id),
    CONSTRAINT ck_vr_rating CHECK (rating BETWEEN 1 AND 4),
    CONSTRAINT ck_vr_state_before CHECK (state_before IN ('NEW', 'LEARNING', 'REVIEW', 'RELEARNING')),
    CONSTRAINT ck_vr_state_after CHECK (state_after IN ('LEARNING', 'REVIEW', 'RELEARNING')),
    CONSTRAINT ck_vr_retrievability CHECK (retrievability IS NULL OR retrievability BETWEEN 0 AND 1),
    CONSTRAINT ck_vr_duration CHECK (duration_ms IS NULL OR duration_ms BETWEEN 0 AND 3600000)
);
CREATE INDEX ix_vr_user_reviewed ON vocabulary_reviews (user_id, reviewed_at DESC);
CREATE INDEX ix_vr_user_word ON vocabulary_reviews (user_id, vocabulary_id, reviewed_at);
CREATE INDEX ix_vr_session ON vocabulary_reviews (session_id);

-- ---------------------------------------------------------------------------
-- Daily activity per user and *local* learning date (streaks)
-- ---------------------------------------------------------------------------

CREATE TABLE user_daily_activity (
    user_id           UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    local_date        DATE        NOT NULL,
    timezone          VARCHAR(64) NOT NULL,
    reviews           INTEGER     NOT NULL DEFAULT 0,
    new_words         INTEGER     NOT NULL DEFAULT 0,
    exercise_answers  INTEGER     NOT NULL DEFAULT 0,
    lessons_completed INTEGER     NOT NULL DEFAULT 0,
    active_seconds    INTEGER     NOT NULL DEFAULT 0,
    first_activity_at TIMESTAMPTZ NOT NULL,
    last_activity_at  TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (user_id, local_date),
    CONSTRAINT ck_uda_counts CHECK (reviews >= 0 AND new_words >= 0 AND exercise_answers >= 0
        AND lessons_completed >= 0 AND active_seconds >= 0)
);

-- Backfill from Phase 3 lesson activity so existing streaks start from real history.
-- Learning day = local wall-clock time minus 4 h (day starts 04:00), in the user's profile time zone.
INSERT INTO user_daily_activity (user_id, local_date, timezone, exercise_answers, lessons_completed, active_seconds,
                                 first_activity_at, last_activity_at)
SELECT a.user_id, a.local_date, p.timezone,
       count(*) FILTER (WHERE a.kind = 'answer'),
       count(*) FILTER (WHERE a.kind = 'lesson'),
       coalesce(sum(a.seconds), 0),
       min(a.at), max(a.at)
FROM (
    SELECT ea.user_id, 'answer' AS kind, ea.created_at AS at, 0 AS seconds,
           ((ea.created_at AT TIME ZONE pr.timezone) - INTERVAL '4 hours')::date AS local_date
    FROM exercise_attempts ea JOIN user_profiles pr ON pr.user_id = ea.user_id
    UNION ALL
    SELECT la.user_id, 'lesson', la.completed_at, la.active_seconds,
           ((la.completed_at AT TIME ZONE pr.timezone) - INTERVAL '4 hours')::date
    FROM lesson_attempts la JOIN user_profiles pr ON pr.user_id = la.user_id
    WHERE la.status = 'COMPLETED'
) a
JOIN user_profiles p ON p.user_id = a.user_id
GROUP BY a.user_id, a.local_date, p.timezone;
