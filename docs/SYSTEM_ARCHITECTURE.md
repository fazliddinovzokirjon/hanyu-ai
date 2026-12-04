# HanYu AI — System Architecture

## 1. Overview

```
 ┌────────────────────────────┐        HTTPS         ┌──────────────────────────────┐
 │  PWA (React + TS + Vite)   │ ───────────────────▶ │  Spring Boot 3 API (Java 17) │
 │  • Service worker (Workbox)│   /api/v1/*  (JSON)  │  • Security (JWT, rate limit)│
 │  • IndexedDB offline store │ ◀─────────────────── │  • Learning / SRS / Progress │
 │  • Web Speech / MediaRec.  │                      │  • AI service layer          │
 └────────────────────────────┘                      │  • Speech service layer      │
              ▲  static assets                       └──────┬──────────────┬────────┘
              │                                             │ JPA/Flyway   │ HTTPS
       ┌──────┴──────┐                               ┌──────▼─────┐  ┌─────▼──────────────┐
       │   nginx     │  (prod: serves SPA, proxies   │ PostgreSQL │  │ LLM / STT / TTS    │
       └─────────────┘   /api to backend)            │    16      │  │ providers (pluggable)│
                                                     └────────────┘  └────────────────────┘
```

* **Single origin in production**: nginx serves the SPA and reverse-proxies `/api/` to the
  backend, so no CORS is needed in prod and cookies/headers stay same-site.
* **Dev**: Vite dev server (port 5173) proxies `/api` to `localhost:8080`; CORS is also
  configured for explicit origins.
* All provider secrets live only in the backend environment.

## 2. Repository layout

```
hanyu-ai/
├── backend/                 Spring Boot service (Maven)
│   └── src/main/java/uz/hanyu/
│       ├── HanyuApplication.java
│       ├── config/          security, CORS, properties, clock
│       ├── common/          error handling, API envelope, request-id filter
│       ├── system/          health / version endpoints
│       ├── auth/            registration, login, JWT, refresh tokens (Phase 2)
│       ├── user/            profile, settings, daily goal (Phase 2)
│       ├── ratelimit/       Bucket4j limits (Phase 2)
│       ├── content/         stages roadmap (Phase 1)
│       ├── learning/        courses, lessons, grading, attempts, progress (Phase 3)
│       ├── vocab/           dictionary, FSRS-6 scheduler, reviews, sessions, stats, streaks (Phase 4)
│       ├── pronunciation/   (Phase 5) pinyin tables, tone drills
│       ├── ai/              (Phase 6) provider abstraction, tutor, prompts
│       ├── speech/          (Phase 7) STT / TTS / pronunciation providers
│       ├── scenario/        (Phase 8) real-life simulations
│       └── analytics/       (Phase 9) progress, mistakes, recommendations
├── frontend/                React PWA (+ nginx.conf, Dockerfile)
│   ├── public/icons/        generated PWA icons (scripts/generate-icons.mjs)
│   └── src/
│       ├── app/             router, layout
│       ├── components/      reusable UI (NavBar, Card, SpeakButton, …)
│       ├── features/        feature folders mirroring backend modules
│       ├── i18n/            Uzbek strings (single source of UI text)
│       ├── lib/             api client, theme, hooks
│       └── styles/
├── content/                 course source (JSON) + verification/seed generator (Phase 3)
├── docker-compose.yml
└── docs/
```

Package-by-feature on both sides keeps each phase self-contained.

## 3. Backend

| Concern | Choice | Notes |
|---|---|---|
| Runtime | Java 17 (LTS), Spring Boot 3.3.x | compiled with `--release 17` |
| Web | Spring MVC, Bean Validation | REST, JSON, versioned under `/api/v1` |
| Persistence | Spring Data JPA (Hibernate 6), PostgreSQL 16 | `ddl-auto=validate`; schema owned by Flyway |
| Migrations | Flyway | `db/migration/V{n}__*.sql`; content seeds as separate versioned migrations |
| Security | Spring Security 6, stateless, OAuth2 resource server | HS256 access JWT (Nimbus, 15 min) + opaque rotating refresh token (30 days, SHA-256 hashed in DB, HttpOnly cookie) |
| Rate limiting | Bucket4j + Caffeine (in-memory, per user/IP/e-mail) | stricter buckets for `/auth/*`; `/ai/*` in Phase 6 |
| Errors | RFC 7807 `ProblemDetail` | stable `code` field the frontend maps to Uzbek text |
| Observability | Actuator (`health`, `info`), structured logs with `X-Request-Id` | |
| Tests | JUnit 5, Spring Boot Test, MockMvc | integration tests run against a real PostgreSQL |

### 3.1 Authentication & sessions (Phase 2)

```
register/login ──► 200 { accessToken (JWT, 15 min), user }  +  Set-Cookie: hanyu_rt=<opaque>
                                                               HttpOnly; Secure; SameSite=Strict;
                                                               Path=/api/v1/auth; Max-Age=30d
API call ──► Authorization: Bearer <accessToken>
   └─ 401 ──► POST /auth/refresh (cookie) ──► new access token + rotated cookie ──► retry once
```

* **Access token**: HS256 JWT (`iss=hanyu-ai`, `sub`=user UUID, `typ=access`, `roles`), validated by
  Spring Security's resource server with issuer, type and subject checks. Kept **only in memory**
  in the browser (never `localStorage`), so XSS cannot read a long-lived credential.
* **Refresh token**: 32 random bytes, stored as SHA-256 hash in `refresh_tokens`, rotated on every
  use and grouped in a *family*. Presenting an already-rotated token later than the 30 s grace
  window revokes the whole family (`REUSE_DETECTED`). Within the window (two tabs refreshing at
  once) the server answers `409 REFRESH_CONFLICT` and the client retries after 400 ms with the
  cookie the other tab received. Expired rows are purged daily (03:17, `hanyu.auth.cleanup-cron`).
* **CSRF**: disabled. No endpoint authenticates via cookie except `/auth/refresh` and `/auth/logout`;
  the cookie is `SameSite=Strict` and scoped to `/api/v1/auth`, and refresh only returns a token in
  the response body, which a cross-site page cannot read (CORS allow-list).
* **Passwords**: BCrypt cost 12; policy ≥ 8 chars, ≤ 72 UTF-8 bytes (BCrypt limit), at least one
  letter and one digit (same rules in the UI). Unknown e-mails are compared against a dummy hash so
  login timing does not reveal registered addresses; `ACCOUNT_DISABLED` is only returned after a
  correct password. Changing the password revokes every refresh token.
* **Logout** revokes the presented refresh token and clears the cookie; **logout-all** revokes every
  family. Already-issued access tokens remain valid until expiry (≤ 15 min) — accepted trade-off
  of stateless JWTs.
* **Rate limits** (defaults, `hanyu.rate-limit.*`): login 20/min per IP and 10/15 min per e-mail;
  register 10/h per IP; refresh 60/min per IP; other API calls 300/min per user, 120/min per
  anonymous IP. Exceeding returns `429 RATE_LIMITED` + `Retry-After`. Client IP comes from
  `X-Forwarded-For` (`forward-headers-strategy: framework`), so the proxy in front of the backend
  must overwrite it — the bundled nginx sets it to `$remote_addr`. Buckets are per instance.
* **Frontend**: `AuthProvider` restores the session on load via `/auth/refresh`; it distinguishes
  *anonymous* (401) from *offline* (network error) so a dropped connection never logs the user out.
  `RequireAuth` guards Home, Practice, Tutor and Profile (Learn stays public) and returns the user to
  the page they originally requested after login/registration.

### 3.2 Lesson engine (Phase 3)

```
content/*.json ──build.mjs──► verify vs CC-CEDICT + HSK lists ──► V4 seed (Flyway) ──► PostgreSQL
                                   (fails on any unverifiable Chinese)

GET  /courses/{code}, /lessons/{code}        public, cacheable; prompts only, never solutions
POST /lessons/{code}/attempts               start or resume (409 LESSON_LOCKED until prerequisites done)
PUT  /lesson-attempts/{id}/position         step + active seconds ("continue where you left off")
POST /lesson-attempts/{id}/answers          graded on the server, stored, returns solution + explanation
POST /lesson-attempts/{id}/complete         score from first assessment answers → lesson_progress
GET  /progress/courses/{code}, /progress/summary
```

* **Read model**: `CourseQueryService` reads the immutable, seeded content with `JdbcClient` (plain SQL,
  no entities). Attempts and progress are also written with SQL (`INSERT … ON CONFLICT`, row locks with
  `SELECT … FOR UPDATE`) because they are small state transitions, not rich aggregates.
* **Grading** (`ExerciseGrader`): choice exercises by option id, matching requires every pair, tile
  exercises compare tile *texts* against every accepted order (so identical tiles are interchangeable
  and alternative word orders count). Malformed answers → `400 INVALID_ANSWER`, nothing stored.
* **Scoring**: only the first answer to each assessment question counts (`409 ALREADY_ANSWERED` for a
  second one); listening may be skipped when the device has no Chinese voice and is then excluded from
  the maximum; `passed = percent ≥ pass_percent` (70). Practice answers are stored but never scored.
* **Time**: the client reports seconds the page was visible; the server clamps it to the wall-clock
  time since the attempt started (max 4 h).
* **Authorization**: every attempt query is `WHERE id = :id AND user_id = :token_subject` — another
  user's attempt is a plain 404.
* **Recommendations**: next lesson = first unlocked, not completed lesson in course order; review =
  completed lesson with best score < 80 %; weak topic = accuracy < 70 % with ≥ 3 answers.

### 3.3 Vocabulary & spaced repetition (Phase 4)

```
GET  /vocabulary, /vocabulary/all, /vocabulary/categories, /vocabulary/{id}   public dictionary (cacheable)
GET  /srs/queue?mode=DAILY|DIFFICULT     due learning cards + reviews due today + new words up to the daily goal
GET  /srs/cards?ids=…                    chosen words (from the dictionary or the difficult list)
POST /srs/sessions, /srs/sessions/{id}/finish
POST /srs/reviews                        rating AGAIN|HARD|GOOD|EASY, idempotent by clientReviewId
PUT  /srs/words/{id}/difficult           learner's own "difficult" flag
GET  /srs/progress, /srs/stats, /srs/streak
```

* **Algorithm — FSRS-6.** `uz.hanyu.vocab.srs.Fsrs` is a port of the reference implementation
  py-fsrs 6.3.4 (default parameters, desired retention 0.9, learning steps 1 min / 10 min, relearning
  10 min, maximum interval 100 years). `FsrsReferenceTest` replays 452 reviews generated by py-fsrs and
  requires identical states, steps, stability, difficulty and due times. Fuzz (±a few days on longer
  intervals, as in py-fsrs) uses a seeded random per user/word/repetition so it is reproducible.
* **Time zones.** All instants are UTC (`timestamptz`) from an injectable `Clock`. Everything daily —
  "today", the new-word limit, the review queue horizon, streaks, forecast — uses `LearningDay`: the
  learner's profile time zone, day starting at 04:00 local wall-clock time (so DST days are 23 or 25 h,
  tested). Learning-step cards (minutes) are scheduled by exact instant; review cards are due on their
  local day.
* **Daily queue.** Learning/relearning cards due within 20 min (learn-ahead), review cards due before the
  end of the local day, then new words up to `daily_goals.new_words_per_day` minus words introduced
  today. New words are taken from completed lessons first, then in course order.
* **Safety.** Every query is scoped to the token's user; a per-(user, word) transaction advisory lock
  serialises concurrent ratings (even of never-seen words); a retried request with the same
  `clientReviewId` returns the stored result (`replayed: true`) instead of applying it twice.
* **What the client gets.** Flashcards are self-graded, so the card's answer side is part of the card,
  but the UI does not render it before the learner reveals it and nothing is graded from it. Exercise
  solutions (Phase 3) remain server-only.
* **Statistics.** *True retention* = share of reviews of Review-state cards rated Hard/Good/Easy (7 and
  30 days, with sample sizes); *predicted* retention = mean FSRS retrievability now (labelled as a model
  estimate); state counts, mature cards (stability ≥ 21 days), difficult words (flag, ≥ 2 lapses or
  difficulty ≥ 7), 7-day forecast, 30-day history, rating distribution, time.
* **Streak.** A local day counts when the learner rated a card or answered/completed a lesson; the
  current streak survives until the end of today; longest streak kept.

### 3.4 Pinyin chart & tone trainer (Phase 5)

```
GET  /pinyin/chart, /pinyin/tone-pairs             public reference data (cacheable, offline)
GET  /tones/drill?type=…&count=1..20               questions: {token, speak, options}
POST /tones/answers {token, choice, responseMs}    graded result
GET  /tones/stats
```

* **Audio.** The device's Chinese voice (Web Speech API) reads the example **characters**, never pinyin
  strings, because voices pronounce characters reliably. Every example character has exactly one
  CC-CEDICT reading, so the voice says the intended syllable and tone. The learner can choose among the
  device's Chinese voices (stored per device). Without a Chinese voice the chart still works, and
  listening drills are not started, with an explanation; no score is faked.
* **Sealed questions.** A question's answer and options are serialised into a `DrillItem` (item id, user
  id, type, item, expected, options, issued at) and encrypted with AES-256-GCM. The key is
  SHA-256("hanyu-ai/tone-drill-items/v1" ‖ JWT signing key), so there is no extra secret. The client gets
  the opaque token, the hanzi to speak and the option labels.
  * A tampered or foreign token is rejected with `400 DRILL_ITEM_INVALID`.
  * A token older than 24 h is rejected with `400 DRILL_ITEM_EXPIRED`.
  * A choice outside the options is rejected with `400 INVALID_ANSWER`.
  * A second answer is rejected with `409 ALREADY_ANSWERED`, via `unique(user_id, item_id)`.
  * The `speak` text is necessarily sent (the device must read it). A learner who can already read the
    character can therefore infer the tone; drills are practice, not assessment.
* **Drill types.**
  * `TONE_ID`: one character, choose tone 1–4.
  * `MINIMAL_PAIR`: two options, for example *mā / mǎ*. The distractor favours the learner's own
    confusions and the classic 2↔3 and 1↔4 pairs.
  * `TONE_PAIR`: a two-syllable word, choose its tone pattern among four. For 3-3 words the 2-3
    distractor is never offered, and the result explains third-tone sandhi.
  * `PINYIN_DICTATION`: same tone, confusable sounds (zh/z/j, ch/c/q, sh/s/x, j/q, z/c, b/p, d/t, g/k,
    n/l, f/h, r/l; an/ang, en/eng, in/ing, ian/iang, uan/uang, u/ü, …). Only real syllables from the
    inventory are offered.
* **Adaptive selection.** Each tone (or tone pattern) gets the weight 1 + 4·(wrong+1)/(answers+2). Unseen
  and weak items come up more often; the response reports the resulting focus shares.
* **Statistics.** Accuracy overall, by drill type, by tone (`TONE_ID` + `MINIMAL_PAIR`) and by the 20
  patterns; a 4×4 confusion matrix (heard → chosen); weak tones (≥ 5 answers, < 70 %).
  * Minimal-pair milestone: at least 80 % over the last 50 minimal-pair answers, and at least 30
    answers.
  * Every answer also counts as `EXERCISE_ANSWER` activity, so it counts towards the streak.

### Error contract

```json
{
  "type": "about:blank",
  "title": "Not Found",
  "status": 404,
  "detail": "Resource not found",
  "code": "NOT_FOUND",
  "requestId": "6f1c…",
  "errors": [ { "field": "email", "code": "Email" } ]
}
```

The frontend never shows `detail` directly; it maps `code` → Uzbek message in `i18n`.

### API style

* `/api/v1/system/health` — liveness + DB check (public).
* `/api/v1/stages` — learning roadmap (public, cacheable).
* `/api/v1/auth/*`, `/api/v1/me/*` (Phase 2); `/api/v1/courses/*`, `/api/v1/lessons/*`,
  `/api/v1/lesson-attempts/*`, `/api/v1/progress/*` (Phase 3); planned: `/api/v1/vocab/*`,
  `/api/v1/reviews/*`, `/api/v1/ai/*`, `/api/v1/speech/*`, `/api/v1/scenarios/*`,
  `/api/v1/analytics/*`.
* Pagination: `?page=&size=` with `{ items, page, size, total }`.

## 4. Frontend

| Concern | Choice |
|---|---|
| Build | Vite 5, TypeScript 5 (strict) |
| UI | React 18, Tailwind CSS 3, CSS variables for theming (light/dark/system) |
| Routing | React Router 6, 5 tabs: Bosh sahifa, Oʻrganish, Mashq, AI Ustoz, Profil; `/login`, `/register`; public: `/learn`, `/learn/lessons/:code`, `/practice/words[/:id]` (dictionary); protected: `/learn/lessons/:code/play`, `/learn/results/:id`, `/progress`, `/practice` (vocabulary hub), `/practice/review`, `/practice/stats` |
| Data | typed `fetch` wrapper with in-memory bearer token, single-flight refresh and one retry on 401; auth state in a React context (React Query to be introduced when lesson data needs caching) |
| PWA | `vite-plugin-pwa` (Workbox `generateSW`), web manifest, maskable icons |
| Offline | Workbox precache for app shell; runtime `NetworkFirst` for content API, `CacheFirst` for audio; IndexedDB for downloaded lessons and queued progress events (Phase 10) |
| Speech | Web Speech API (`speechSynthesis` zh-CN) as TTS fallback; MediaRecorder → backend STT |
| Tests | Vitest + Testing Library |

Mobile-first layout: bottom tab bar on phones, side rail on ≥ `md`. Safe-area insets for
iOS standalone mode. Chinese text uses a CJK font stack (`PingFang SC`, `Noto Sans SC`,
`Microsoft YaHei`, system) so no large web-font download is needed.

## 5. Offline & sync strategy

1. App shell precached → app opens offline.
2. Content GETs cached with `NetworkFirst` (4 s timeout) → last known data offline.
   **Phase 3:** course and lesson JSON (`/api/v1/courses/*`, `/api/v1/lessons/*`) go to the
   `hanyu-lessons-v1` cache. The client writes every lesson it opens to the same cache and falls back to
   it on network errors (`lib/contentCache.ts`), so it also works without an active service worker;
   "Barcha darslarni yuklab olish" downloads a whole stage. Lessons can be *read* offline; answering
   exercises needs the server (grading is server-side) and the player says so.
   **Phase 4:** the dictionary (`/api/v1/vocabulary/all`, categories) is stored the same way the first
   time it is opened (or via "Lugʻatni oflayn uchun yuklab olish") and is searchable/filterable offline on
   the device; the dictionary pages are public so they open even when the session cannot be restored
   offline. Reviews need the server (scheduling is server-side); queuing ratings offline is Phase 10.
3. Phase 10: "Darsni yuklab olish" stores lesson JSON + audio in IndexedDB/Cache Storage.
4. Progress writes go to an outbox in IndexedDB; flushed on reconnect and via Background
   Sync where supported (Chromium). Server endpoints are idempotent (client-generated UUIDs).

## 6. Deployment

* `docker-compose.yml`: `db` (postgres:16-alpine) → `backend` (temurin 17 JRE) →
  `web` (nginx serving built SPA + `/api` proxy). Health checks gate startup order.
* Configuration exclusively via environment variables (`.env`, never committed;
  `.env.example` documents every key).
* Production: any container host (VPS, Fly, Render, ECS). TLS terminated at the edge
  (Caddy/Traefik/cloud LB); PWA requires HTTPS.
* Backups: daily `pg_dump`; Flyway makes schema reproducible.

## 7. Security summary

* BCrypt (strength 12) password hashing; constant-time-ish login for unknown e-mails.
* JWT signed with a ≥ 256-bit secret from env; startup fails if missing in `prod` profile.
* Refresh tokens stored hashed, rotated on use, reuse detection, revocable (logout, logout-all,
  password change).
* `/api/v1/me/*` always acts on the token's subject — there is no user id in the URL to tamper with.
* Bean Validation on every request DTO plus matching database CHECK constraints.
* Rate limiting per IP / user / e-mail (see §3.1); nginx overwrites `X-Forwarded-For`.
* Auth responses are `Cache-Control: no-store`.
* CORS: explicit origin allow-list; no wildcard with credentials.
* Security headers via nginx (CSP, HSTS, X-Content-Type-Options, Referrer-Policy).
* AI and speech keys only on backend; per-user quotas.
