-- HanYu AI — V3: verified content model, lesson engine, learning progress
-- See docs/DATABASE_DESIGN.md §2–§5. Content rows are seeded by V4 (generated from content/ by
-- content/tools/build.mjs, which verifies every Chinese string against the cited sources).

-- ---------------------------------------------------------------------------
-- Provenance
-- ---------------------------------------------------------------------------

CREATE TABLE content_sources (
    code       VARCHAR(32)  PRIMARY KEY,
    title      VARCHAR(200) NOT NULL,
    url        VARCHAR(300),
    license    VARCHAR(100) NOT NULL,
    version    VARCHAR(60),
    notes      TEXT,
    created_at TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- Vocabulary and sentences
--   review_status     — the Chinese side (characters, pinyin, English gloss):
--       DRAFT            authored, not checked
--       SOURCE_VERIFIED  matched against the cited dictionary/word list by the build tool
--       EXPERT_REVIEWED  additionally reviewed by a qualified teacher
--   uz_review_status  — the Uzbek translation: DRAFT until an expert has reviewed it.
-- ---------------------------------------------------------------------------

CREATE TABLE vocabulary (
    id               UUID         PRIMARY KEY,
    hanzi            VARCHAR(32)  NOT NULL,
    pinyin           VARCHAR(120) NOT NULL,
    pinyin_numeric   VARCHAR(120) NOT NULL,
    tones            SMALLINT[]   NOT NULL,
    part_of_speech   VARCHAR(16)  NOT NULL,
    meaning_uz       VARCHAR(300) NOT NULL,
    meaning_en       VARCHAR(300),
    usage_note_uz    TEXT,
    hsk2_level       SMALLINT,
    hsk3_level       SMALLINT,
    audio_url        VARCHAR(300),
    source_code      VARCHAR(32)  NOT NULL REFERENCES content_sources (code),
    review_status    VARCHAR(16)  NOT NULL DEFAULT 'DRAFT',
    uz_review_status VARCHAR(16)  NOT NULL DEFAULT 'DRAFT',
    verified_at      TIMESTAMPTZ,
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT uq_vocabulary_reading UNIQUE (hanzi, pinyin_numeric),
    CONSTRAINT ck_vocabulary_pos CHECK (part_of_speech IN (
        'NOUN', 'VERB', 'ADJECTIVE', 'PRONOUN', 'NUMERAL', 'MEASURE_WORD', 'ADVERB', 'PARTICLE',
        'PREPOSITION', 'CONJUNCTION', 'INTERJECTION', 'TIME_WORD', 'PROPER_NOUN', 'PHRASE')),
    CONSTRAINT ck_vocabulary_review CHECK (review_status IN ('DRAFT', 'SOURCE_VERIFIED', 'EXPERT_REVIEWED')),
    CONSTRAINT ck_vocabulary_uz_review CHECK (uz_review_status IN ('DRAFT', 'EXPERT_REVIEWED')),
    CONSTRAINT ck_vocabulary_verified_at CHECK (review_status = 'DRAFT' OR verified_at IS NOT NULL),
    CONSTRAINT ck_vocabulary_hsk CHECK (hsk2_level BETWEEN 1 AND 6 AND hsk3_level BETWEEN 1 AND 7),
    CONSTRAINT ck_vocabulary_tones CHECK (cardinality(tones) >= 1 AND tones <@ ARRAY[1, 2, 3, 4, 5]::SMALLINT[])
);

CREATE TABLE sentences (
    id                UUID         PRIMARY KEY,
    key               VARCHAR(64)  NOT NULL UNIQUE,
    hanzi             VARCHAR(200) NOT NULL,
    pinyin            VARCHAR(400) NOT NULL,
    translation_uz    VARCHAR(400) NOT NULL,
    translation_en    VARCHAR(400),
    source_code       VARCHAR(32)  NOT NULL REFERENCES content_sources (code),
    review_status     VARCHAR(16)  NOT NULL DEFAULT 'DRAFT',
    uz_review_status  VARCHAR(16)  NOT NULL DEFAULT 'DRAFT',
    verification_note VARCHAR(300),
    verified_at       TIMESTAMPTZ,
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ck_sentences_review CHECK (review_status IN ('DRAFT', 'SOURCE_VERIFIED', 'EXPERT_REVIEWED')),
    CONSTRAINT ck_sentences_uz_review CHECK (uz_review_status IN ('DRAFT', 'EXPERT_REVIEWED')),
    CONSTRAINT ck_sentences_verified_at CHECK (review_status = 'DRAFT' OR verified_at IS NOT NULL)
);

CREATE TABLE vocabulary_examples (
    vocabulary_id UUID     NOT NULL REFERENCES vocabulary (id) ON DELETE CASCADE,
    sentence_id   UUID     NOT NULL REFERENCES sentences (id) ON DELETE CASCADE,
    position      SMALLINT NOT NULL,
    PRIMARY KEY (vocabulary_id, sentence_id)
);
CREATE INDEX ix_vocabulary_examples_sentence ON vocabulary_examples (sentence_id);

-- ---------------------------------------------------------------------------
-- Lessons
-- ---------------------------------------------------------------------------

CREATE TABLE lessons (
    id                UUID         PRIMARY KEY,
    stage_id          SMALLINT     NOT NULL REFERENCES learning_stages (id),
    code              VARCHAR(64)  NOT NULL UNIQUE,
    position          SMALLINT     NOT NULL,
    kind              VARCHAR(16)  NOT NULL,
    title_uz          VARCHAR(200) NOT NULL,
    title_zh          VARCHAR(60),
    title_pinyin      VARCHAR(120),
    summary_uz        TEXT         NOT NULL,
    objectives_uz     JSONB        NOT NULL,
    estimated_minutes SMALLINT     NOT NULL,
    pass_percent      SMALLINT     NOT NULL DEFAULT 70,
    uz_review_status  VARCHAR(16)  NOT NULL DEFAULT 'DRAFT',
    published         BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT uq_lessons_stage_position UNIQUE (stage_id, position),
    CONSTRAINT ck_lessons_position CHECK (position > 0),
    CONSTRAINT ck_lessons_kind CHECK (kind IN ('PINYIN', 'TONES', 'PRONUNCIATION', 'VOCABULARY', 'GRAMMAR', 'DIALOGUE')),
    CONSTRAINT ck_lessons_objectives CHECK (jsonb_typeof(objectives_uz) = 'array' AND jsonb_array_length(objectives_uz) > 0),
    CONSTRAINT ck_lessons_minutes CHECK (estimated_minutes BETWEEN 1 AND 120),
    CONSTRAINT ck_lessons_pass CHECK (pass_percent BETWEEN 1 AND 100),
    CONSTRAINT ck_lessons_uz_review CHECK (uz_review_status IN ('DRAFT', 'EXPERT_REVIEWED'))
);

CREATE TABLE lesson_prerequisites (
    lesson_id       UUID NOT NULL REFERENCES lessons (id) ON DELETE CASCADE,
    prerequisite_id UUID NOT NULL REFERENCES lessons (id) ON DELETE CASCADE,
    PRIMARY KEY (lesson_id, prerequisite_id),
    CONSTRAINT ck_lesson_prerequisites_self CHECK (lesson_id <> prerequisite_id)
);
CREATE INDEX ix_lesson_prerequisites_prerequisite ON lesson_prerequisites (prerequisite_id);

CREATE TABLE lesson_vocabulary (
    lesson_id     UUID     NOT NULL REFERENCES lessons (id) ON DELETE CASCADE,
    vocabulary_id UUID     NOT NULL REFERENCES vocabulary (id),
    position      SMALLINT NOT NULL,
    PRIMARY KEY (lesson_id, vocabulary_id),
    CONSTRAINT uq_lesson_vocabulary_position UNIQUE (lesson_id, position)
);
CREATE INDEX ix_lesson_vocabulary_vocabulary ON lesson_vocabulary (vocabulary_id);

CREATE TABLE lesson_sections (
    id        UUID         PRIMARY KEY,
    lesson_id UUID         NOT NULL REFERENCES lessons (id) ON DELETE CASCADE,
    position  SMALLINT     NOT NULL,
    kind      VARCHAR(16)  NOT NULL,
    title_uz  VARCHAR(200) NOT NULL,
    body      JSONB        NOT NULL DEFAULT '{}'::jsonb,
    CONSTRAINT uq_lesson_sections_position UNIQUE (lesson_id, position),
    CONSTRAINT ck_lesson_sections_kind CHECK (kind IN ('TEXT', 'TABLE', 'WORDS', 'EXAMPLES', 'TIP')),
    CONSTRAINT ck_lesson_sections_body CHECK (jsonb_typeof(body) = 'object')
);

-- Words / sentences shown in WORDS and EXAMPLES sections (real foreign keys, not JSON refs).
CREATE TABLE lesson_section_items (
    section_id    UUID     NOT NULL REFERENCES lesson_sections (id) ON DELETE CASCADE,
    position      SMALLINT NOT NULL,
    vocabulary_id UUID     REFERENCES vocabulary (id),
    sentence_id   UUID     REFERENCES sentences (id),
    PRIMARY KEY (section_id, position),
    CONSTRAINT ck_lesson_section_items_one CHECK ((vocabulary_id IS NULL) <> (sentence_id IS NULL))
);

-- ---------------------------------------------------------------------------
-- Exercises. `prompt` is public; `solution` never leaves the server before an answer.
-- ---------------------------------------------------------------------------

CREATE TABLE exercises (
    id             UUID        PRIMARY KEY,
    lesson_id      UUID        NOT NULL REFERENCES lessons (id) ON DELETE CASCADE,
    part           VARCHAR(16) NOT NULL,
    position       SMALLINT    NOT NULL,
    type           VARCHAR(24) NOT NULL,
    topic          VARCHAR(24) NOT NULL,
    prompt         JSONB       NOT NULL,
    solution       JSONB       NOT NULL,
    explanation_uz TEXT,
    points         SMALLINT    NOT NULL DEFAULT 1,
    CONSTRAINT uq_exercises_position UNIQUE (lesson_id, part, position),
    CONSTRAINT ck_exercises_part CHECK (part IN ('PRACTICE', 'ASSESSMENT')),
    CONSTRAINT ck_exercises_type CHECK (type IN (
        'MULTIPLE_CHOICE', 'MATCHING', 'FILL_BLANK', 'SENTENCE_ORDER', 'LISTENING', 'TRANSLATION',
        'PINYIN_RECOGNITION')),
    CONSTRAINT ck_exercises_topic CHECK (topic IN (
        'PINYIN', 'INITIALS', 'FINALS', 'TONES', 'TONE_CHANGES', 'PRONUNCIATION', 'GREETINGS',
        'INTRODUCTIONS', 'NUMBERS', 'DATES', 'TIME', 'QUESTIONS', 'SENTENCE_STRUCTURE', 'VOCABULARY')),
    CONSTRAINT ck_exercises_points CHECK (points BETWEEN 1 AND 10)
);

CREATE TABLE exercise_vocabulary (
    exercise_id   UUID NOT NULL REFERENCES exercises (id) ON DELETE CASCADE,
    vocabulary_id UUID NOT NULL REFERENCES vocabulary (id),
    PRIMARY KEY (exercise_id, vocabulary_id)
);
CREATE INDEX ix_exercise_vocabulary_vocabulary ON exercise_vocabulary (vocabulary_id);

-- ---------------------------------------------------------------------------
-- Learning progress (always owned by a user; cascades on account deletion)
-- ---------------------------------------------------------------------------

CREATE TABLE lesson_attempts (
    id             UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id        UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    lesson_id      UUID        NOT NULL REFERENCES lessons (id),
    status         VARCHAR(16) NOT NULL DEFAULT 'IN_PROGRESS',
    last_step      SMALLINT    NOT NULL DEFAULT 0,
    active_seconds INTEGER     NOT NULL DEFAULT 0,
    score          SMALLINT,
    max_score      SMALLINT,
    percent        SMALLINT,
    passed         BOOLEAN,
    started_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    completed_at   TIMESTAMPTZ,
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_lesson_attempts_status CHECK (status IN ('IN_PROGRESS', 'COMPLETED', 'ABANDONED')),
    CONSTRAINT ck_lesson_attempts_seconds CHECK (active_seconds >= 0),
    CONSTRAINT ck_lesson_attempts_result CHECK (
        (status = 'COMPLETED') = (completed_at IS NOT NULL AND percent IS NOT NULL AND passed IS NOT NULL)),
    CONSTRAINT ck_lesson_attempts_percent CHECK (percent BETWEEN 0 AND 100)
);
CREATE INDEX ix_lesson_attempts_user_lesson ON lesson_attempts (user_id, lesson_id);
CREATE INDEX ix_lesson_attempts_user_completed ON lesson_attempts (user_id, completed_at DESC);
-- At most one open attempt per user and lesson ("continue where you left off").
CREATE UNIQUE INDEX uq_lesson_attempts_open ON lesson_attempts (user_id, lesson_id) WHERE status = 'IN_PROGRESS';

CREATE TABLE exercise_attempts (
    id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id           UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    lesson_attempt_id UUID        NOT NULL REFERENCES lesson_attempts (id) ON DELETE CASCADE,
    exercise_id       UUID        NOT NULL REFERENCES exercises (id),
    answer            JSONB       NOT NULL,
    correct           BOOLEAN     NOT NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_exercise_attempts_lesson_attempt ON exercise_attempts (lesson_attempt_id, exercise_id);
CREATE INDEX ix_exercise_attempts_user ON exercise_attempts (user_id, created_at DESC);
CREATE INDEX ix_exercise_attempts_exercise ON exercise_attempts (exercise_id);

CREATE TABLE lesson_progress (
    user_id              UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    lesson_id            UUID        NOT NULL REFERENCES lessons (id),
    status               VARCHAR(16) NOT NULL,
    best_percent         SMALLINT,
    last_percent         SMALLINT,
    attempts_count       INTEGER     NOT NULL DEFAULT 0,
    completions_count    INTEGER     NOT NULL DEFAULT 0,
    total_active_seconds INTEGER     NOT NULL DEFAULT 0,
    first_completed_at   TIMESTAMPTZ,
    last_activity_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, lesson_id),
    CONSTRAINT ck_lesson_progress_status CHECK (status IN ('IN_PROGRESS', 'COMPLETED')),
    CONSTRAINT ck_lesson_progress_completed CHECK ((status = 'COMPLETED') = (first_completed_at IS NOT NULL)),
    CONSTRAINT ck_lesson_progress_percent CHECK (best_percent BETWEEN 0 AND 100 AND last_percent BETWEEN 0 AND 100)
);
CREATE INDEX ix_lesson_progress_lesson ON lesson_progress (lesson_id);

CREATE TABLE user_vocabulary (
    user_id           UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    vocabulary_id     UUID        NOT NULL REFERENCES vocabulary (id),
    correct_count     INTEGER     NOT NULL DEFAULT 0,
    incorrect_count   INTEGER     NOT NULL DEFAULT 0,
    last_correct      BOOLEAN     NOT NULL,
    first_seen_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_practiced_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, vocabulary_id),
    CONSTRAINT ck_user_vocabulary_counts CHECK (correct_count >= 0 AND incorrect_count >= 0)
);
CREATE INDEX ix_user_vocabulary_vocabulary ON user_vocabulary (vocabulary_id);
