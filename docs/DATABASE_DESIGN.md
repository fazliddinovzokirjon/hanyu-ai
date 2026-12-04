# HanYu AI — Database Design

PostgreSQL 16. Schema owned by Flyway (`backend/src/main/resources/db/migration`).
Hibernate runs with `ddl-auto=validate`.

## Conventions

* **Identifiers:** `uuid` (generated with `gen_random_uuid()`) for user-owned and
  high-volume rows; `smallint`/`int` identity or natural codes for small reference tables
  (stages, levels) where stable codes matter.
* **Timestamps:** `created_at timestamptz not null default now()`, `updated_at timestamptz not null default now()`
  (maintained by JPA auditing).
* **Naming:** `snake_case`, singular entity → plural table (`users`, `lessons`).
* **Foreign keys** always declared; `on delete cascade` only for strictly owned children
  (e.g. `conversation_messages` → `conversations`).
* **Enums** stored as `varchar` + `check` constraint (portable, migration-friendly).
* **Indexes** on every FK and on hot query paths (`due_at` for SRS).
* Content rows carry `review_status` (`DRAFT`, `VERIFIED`) and `source` for traceability.

## Entity groups

### 1. Identity & profile (Phase 2 — `V2__identity.sql`, implemented)

| Table | Columns | Constraints |
|---|---|---|
| `users` | `id uuid pk`, `email varchar(254)`, `password_hash`, `role` (`USER`,`ADMIN`), `enabled`, `last_login_at`, `password_changed_at`, timestamps | unique index on `email`; CHECK e-mail is stored trimmed + lower-case (instead of `citext`, so no extension is needed) |
| `refresh_tokens` | `id uuid`, `user_id fk cascade`, `family_id`, `token_hash varchar(64)` (SHA-256 hex), `expires_at`, `revoked_at`, `revoked_reason` (`ROTATED`,`LOGOUT`,`LOGOUT_ALL`,`REUSE_DETECTED`,`PASSWORD_CHANGED`), `replaced_by fk`, `user_agent`, `created_at` | unique `token_hash`; `revoked_at`/`revoked_reason` both set or both null; indexes on user, family, expiry |
| `user_profiles` | `user_id pk/fk cascade`, `display_name` (1–60), `interface_language` (`uz` only until another translation ships), `timezone` (IANA, default `Asia/Tashkent`), `learning_goal` (`LIVE_IN_CHINA`,`TRAVEL`,`WORK`,`STUDY`,`CONVERSATION`,`HSK_EXAM`), `current_level_code fk → learning_levels` (default `A0`) | CHECKs for each enum/length |
| `user_settings` | `user_id pk/fk cascade`, `theme` (`SYSTEM`,`LIGHT`,`DARK`), `audio_speed numeric(3,2)` 0.50–1.25, `show_pinyin`, `reminders_enabled`, `reminder_time time` (default 19:00, in the profile timezone), `reminder_days smallint` bitmask Mon=1 … Sun=64 | CHECK reminders enabled ⇒ at least one day |
| `daily_goals` | `user_id pk/fk cascade`, `vocabulary_minutes`, `pronunciation_minutes`, `listening_minutes`, `speaking_minutes`, `conversation_minutes` (0–120 each, default 10), `new_words_per_day` (0–50, default 10) | CHECK total 5–300 min |

Profile, settings and daily goal rows are created in the same transaction as the user.
Deleting a user cascades to all identity rows.

### 2. Curriculum and lesson engine (V1 + `V3__lesson_engine.sql`, implemented)

| Table | Columns | Notes |
|---|---|---|
| `learning_levels`, `courses`, `learning_stages` | as in V1 | 5 levels, 1 course, 5 stages |
| `lessons` | `id uuid`, `stage_id fk`, `code unique`, `position` (unique per stage), `kind` (`PINYIN`,`TONES`,`PRONUNCIATION`,`VOCABULARY`,`GRAMMAR`,`DIALOGUE`), `title_uz`, `title_zh`, `title_pinyin`, `summary_uz`, `objectives_uz jsonb[]`, `estimated_minutes`, `pass_percent` (default 70), `uz_review_status`, `published` | |
| `lesson_prerequisites` | `lesson_id`, `prerequisite_id` — pk(both) | a lesson unlocks when every prerequisite is COMPLETED |
| `lesson_vocabulary` | `lesson_id`, `vocabulary_id`, `position` | the lesson's word list |
| `lesson_sections` | `id`, `lesson_id`, `position`, `kind` (`TEXT`,`TABLE`,`WORDS`,`EXAMPLES`,`TIP`), `title_uz`, `body jsonb` | explanations in Uzbek |
| `lesson_section_items` | `section_id`, `position`, `vocabulary_id` **or** `sentence_id` | real FKs instead of JSON references |
| `exercises` | `id`, `lesson_id`, `part` (`PRACTICE`,`ASSESSMENT`), `position`, `type` (`MULTIPLE_CHOICE`,`MATCHING`,`FILL_BLANK`,`SENTENCE_ORDER`,`LISTENING`,`TRANSLATION`,`PINYIN_RECOGNITION`), `topic` (14 values, used for weak-topic analysis), `prompt jsonb` (public), `solution jsonb` (never sent before an answer), `explanation_uz`, `points` | |
| `exercise_vocabulary` | `exercise_id`, `vocabulary_id` | feeds vocabulary retention |

### 3. Verified content (V3 schema, `V4__seed_beginner_course.sql` data)

| Table | Columns |
|---|---|
| `content_sources` | `code pk` (`CC-CEDICT`, `HSK-LISTS`, `HANYU-AI`), `title`, `url`, `license`, `version` |
| `vocabulary` | `id`, `hanzi`, `pinyin` (tone marks), `pinyin_numeric`, `tones smallint[]`, `part_of_speech`, `meaning_uz`, `meaning_en` (CC-CEDICT senses), `usage_note_uz`, `hsk2_level`, `hsk3_level`, `audio_url` (null — device TTS), `source_code fk`, `review_status` (`DRAFT`/`SOURCE_VERIFIED`/`EXPERT_REVIEWED`), `uz_review_status` (`DRAFT`/`EXPERT_REVIEWED`), `verified_at`; unique (`hanzi`,`pinyin_numeric`) |
| `sentences` | `id`, `key unique`, `hanzi`, `pinyin`, `translation_uz`, `translation_en`, `source_code`, `review_status`, `uz_review_status`, `verification_note`, `verified_at` |
| `vocabulary_examples` | `vocabulary_id`, `sentence_id`, `position` |

CHECK constraints: a row cannot be `SOURCE_VERIFIED` without `verified_at`; tones ∈ 1–5; HSK 2.0 ∈ 1–6,
HSK 3.0 ∈ 1–7 (7 = band 7–9). V4 is **generated** by `content/tools/build.mjs` from `content/*.json` and
fails to generate if any Chinese string cannot be verified (see `content/README.md`). Seed contents:
12 lessons, 131 words, 72 sentences, 144 exercises.

### 3b. Learning progress (V3, implemented)

| Table | Columns | Notes |
|---|---|---|
| `lesson_attempts` | `id`, `user_id fk cascade`, `lesson_id`, `status` (`IN_PROGRESS`,`COMPLETED`,`ABANDONED`), `last_step`, `active_seconds`, `score`, `max_score`, `percent`, `passed`, `started_at`, `completed_at` | partial unique index: one open attempt per user + lesson ("continue") |
| `exercise_attempts` | `id`, `user_id`, `lesson_attempt_id fk cascade`, `exercise_id`, `answer jsonb`, `correct`, `created_at` | **every** answer, including practice retries and skipped listening |
| `lesson_progress` | pk(`user_id`,`lesson_id`), `status` (`IN_PROGRESS`,`COMPLETED`), `best_percent`, `last_percent`, `attempts_count`, `completions_count`, `total_active_seconds`, `first_completed_at`, `last_activity_at` | |
| `user_vocabulary` | pk(`user_id`,`vocabulary_id`), `correct_count`, `incorrect_count`, `last_correct`, `first_seen_at`, `last_practiced_at` | retention = share of practised words whose last answer was correct |

Scoring uses only the **first** answer to each assessment exercise; skipped listening questions are
excluded from the maximum. All progress rows cascade when the user is deleted.

### 4. Vocabulary mastery & spaced repetition (Phase 4 — `V5__vocabulary_srs.sql`, `V6__seed_vocabulary_categories.sql`, implemented)

The existing 131 `vocabulary` rows are reused; V5 only **adds** columns and V6 only **updates** rows
by their natural key (`hanzi`, `pinyin_numeric`), so nothing is duplicated and V1–V4 are untouched.

| Table / column | Columns | Notes |
|---|---|---|
| `vocabulary_categories` | `code pk`, `position unique`, `title_uz` | 13 topics; seeded by V6 from `content/course.json` |
| `vocabulary.category_code` | fk → `vocabulary_categories` | every word categorised (V6, generated from `content/vocabulary.json`) |
| `vocabulary.pinyin_search` | generated column: pinyin lower-cased, tone marks and spaces removed, ü → v | indexed; "nihao", "ni hao", "nǐ hǎo" all match 你好 |
| `user_vocabulary_progress` (**UserVocabularyProgress**) | pk(`user_id`,`vocabulary_id`), `state` (`LEARNING`,`REVIEW`,`RELEARNING`), `step`, `stability`, `difficulty`, `due_at`, `last_review_at`, `reps`, `lapses`, `introduced_at`, `introduced_local_date`, `flagged_difficult` | one FSRS card per user and word; CHECKs: step only outside Review, stability > 0, difficulty 1–10; index (`user_id`,`due_at`) |
| `vocabulary_reviews` (**VocabularyReview**) | `id`, `user_id`, `vocabulary_id`, `session_id`, `client_review_id`, `rating` 1–4, `reviewed_at`, `local_date`, `state_before` (incl. `NEW`), `state_after`, `stability_before/after`, `difficulty_before/after`, `retrievability`, `elapsed_days`, `scheduled_seconds`, `due_before/after`, `duration_ms` | append-only log of every rating with the scheduler's inputs and outputs (enough to re-optimise FSRS parameters later); unique (`user_id`,`client_review_id`) makes retries idempotent |
| `vocabulary_learning_sessions` (**VocabularyLearningSession**) | `id`, `user_id`, `mode` (`DAILY`,`DIFFICULT`,`EXTRA`), `local_date`, `timezone`, `started_at`, `ended_at`, `new_count`, `review_count`, `again/hard/good/easy_count`, `active_seconds` | active time clamped to wall-clock length |
| `user_daily_activity` | pk(`user_id`,`local_date`), `timezone`, `reviews`, `new_words`, `exercise_answers`, `lessons_completed`, `active_seconds`, `first/last_activity_at` | streaks; written by reviews **and** lessons; V5 backfilled it from Phase 3 lesson history |

`local_date` is the learner's **learning day** in their profile time zone (day starts 04:00 local),
recorded at the time of the activity. Every user-owned row cascades on account deletion.

### 5. Pronunciation reference data and tone drills (Phase 5 — `V7__pronunciation.sql`, `V8__seed_pinyin_chart.sql`, implemented)

| Table | Key columns |
|---|---|
| `pinyin_syllables` | `syllable pk` (written form, `lü`, `ju`), `initial` (`''` = none), `final` (phonological, `ju` → `ü`) — 412 rows: CC-CEDICT inventory minus non-standard (`biang`, `bia`, `fiao`, `ging`) |
| `pinyin_tone_examples` | pk `(syllable, tone 1–4)`, `pinyin`, `pinyin_numeric`, `hanzi`, `gloss_en`, `hsk2_level`, `hsk3_level`, `source_code`, `review_status` — 793 rows; only characters with **one** CC-CEDICT reading that are in the HSK lists |
| `tone_pair_words` | `id uuid`, `hanzi`, `pinyin`, `pinyin_numeric`, `tone1 1–4`, `tone2 1–5` (5 = neutral), glosses, HSK levels; unique `(hanzi, pinyin_numeric)` — 120 words, 20 combinations, no 一/不 (their tone changes) |
| `tone_drill_attempts` | `id`, `user_id fk cascade`, `drill_type` (`TONE_ID`, `MINIMAL_PAIR`, `TONE_PAIR`, `PINYIN_DICTATION`), `item`, `expected`, `chosen`, `correct`, `response_ms`, `item_id` (unique per user — one answer per sealed question), `local_date`, `created_at` |

Reference rows are generated and immutable like the course seed. Drill questions are not stored until
answered: the question lives in an encrypted token on the client (see SYSTEM_ARCHITECTURE §3.4).

### 5b. Speaking & listening attempts (Phase 7)

Lesson quizzes are implemented by `exercises` / `exercise_attempts` above (Phase 3).

| Table | Key columns |
|---|---|
| `speaking_attempts` | `id uuid`, `user_id fk`, `target_text`, `recognized_text`, `recognized_pinyin`, `provider`, `similarity numeric(5,2)`, `feedback jsonb`, `created_at` (audio not stored by default) |
| `listening_attempts` | `id uuid`, `user_id fk`, `item_ref`, `difficulty`, `correct`, `playback_rate`, `replays` |

### 6. AI conversation (Phase 6/8)

| Table | Key columns |
|---|---|
| `conversations` | `id uuid`, `user_id fk`, `mode` (`TUTOR`,`SCENARIO`), `scenario_code null`, `title`, `status`, `summary` (rolling memory) |
| `conversation_messages` | `id uuid`, `conversation_id fk cascade`, `role` (`USER`,`ASSISTANT`,`SYSTEM`), `content text`, `structured jsonb`, `input_tokens`, `output_tokens`, `model`, `created_at` |
| `ai_usage` | `id uuid`, `user_id fk`, `day date`, `requests`, `input_tokens`, `output_tokens`, `cost_micros`; unique(user, day) |

### 7. Progress & analytics (Phase 2/9)

| Table | Key columns |
|---|---|
| `learning_sessions` | `id uuid`, `user_id fk`, `activity` (`VOCAB`,`PRONUNCIATION`,`LISTENING`,`SPEAKING`,`CONVERSATION`,`LESSON`), `started_at`, `duration_seconds`, `lesson_id null` |
| `user_mistakes` | `id uuid`, `user_id fk`, `category` (`TONE`,`WORD_ORDER`,`MEASURE_WORD`,`VOCAB`,`PARTICLE`,…), `example`, `correction`, `occurrences`, `last_seen_at` |
| `learning_recommendations` | `id uuid`, `user_id fk`, `kind`, `target_ref`, `reason_uz`, `priority`, `created_at`, `dismissed_at` |

## Migration plan

| Version | Content | Phase |
|---|---|---|
| `V1__init_curriculum.sql` | `pgcrypto`, `learning_levels`, `courses`, `learning_stages` + seed of 5 levels, 1 course, 5 stages | 1 ✅ |
| `V2__identity.sql` | users, refresh tokens, profiles, settings, daily goals | 2 ✅ |
| `V3__lesson_engine.sql` | sources, vocabulary, sentences, lessons, sections, exercises, attempts, progress | 3 ✅ |
| `V4__seed_beginner_course.sql` | generated, verified beginner course (12 lessons) | 3 ✅ |
| `V5__vocabulary_srs.sql` | categories, pinyin search, FSRS progress, reviews, sessions, daily activity (+ backfill) | 4 ✅ |
| `V6__seed_vocabulary_categories.sql` | generated: category of every existing word | 4 ✅ |
| `V7__pronunciation.sql` | pinyin syllables, tone examples, tone-pair words, tone-drill attempts | 5 ✅ |
| `V8__seed_pinyin_chart.sql` | generated: 412 syllables, 793 tone examples, 120 tone-pair words | 5 ✅ |
| … | speech attempts, AI, analytics | 6–9 |

Seed migrations are immutable once released; corrections ship as new migrations
(`V12__fix_vocab_pinyin_hao.sql`) to keep an audit trail of content changes.
