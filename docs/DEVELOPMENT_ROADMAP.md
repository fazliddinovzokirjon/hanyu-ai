# HanYu AI — Development Roadmap

Each phase ships the smallest complete, tested increment. Status is updated at the end of
every phase. "Done" means implemented **and** verified by automated tests or a documented
manual check — not mocked.

| Phase | Scope | Status |
|---|---|---|
| 0 | Repository inspection, architecture documents | ✅ Done |
| 1 | Foundation: backend skeleton, security baseline, error contract, Flyway V1 + roadmap API, frontend PWA shell in Uzbek, Docker Compose | ✅ Done (see report below) |
| 2 | Auth (register/login/refresh/logout), profile, settings, daily goal, rate limiting | ✅ Done (see report below) |
| 3 | Lesson engine + verified content model, Stage 1 beginner course (12 lessons), progress | ✅ Done (see report below) |
| 4 | Vocabulary (300 verified words), flashcards, SRS | ⏳ Next (awaiting go-ahead) |
| 5 | Pinyin tables, tone lessons, tone quizzes, TTS | ☐ |
| 6 | AI Tutor (provider abstraction, Anthropic provider, structured replies, usage metering) | ☐ |
| 7 | Speaking (STT + transparent feedback) and listening practice | ☐ |
| 8 | Real-life simulations (3 in MVP → 15) | ☐ |
| 9 | Analytics, weekly report, recommendations | ☐ |
| 10 | Offline lesson downloads, outbox sync, push reminders, production deployment | ☐ |

## Phase 1 report

### Delivered

**Backend (`backend/`)**
* Spring Boot 3.3 / Java 17 Maven project, package-by-feature (`uz.hanyu`).
* Profiles: default (local dev), `test`, `prod` (prod requires all secrets via env).
* Spring Security baseline: stateless, CSRF off (token API), public allow-list
  (`/api/v1/system/**`, `/api/v1/stages/**`, `/actuator/health`), everything else → `401` JSON.
* CORS from `hanyu.cors.allowed-origins`.
* RFC 7807 error contract with stable `code` + `requestId`; `X-Request-Id` filter with MDC logging.
* Flyway `V1__init_curriculum.sql`: `learning_levels`, `courses`, `learning_stages`
  (+ seed of the 5-stage roadmap in Uzbek, with milestones).
* Endpoints: `GET /api/v1/system/health` (DB check), `GET /api/v1/stages`, `GET /api/v1/stages/{code}`.
* Integration tests against real PostgreSQL (Flyway migrate, endpoints, 401/404 contracts, CORS).

**Frontend (`frontend/`)**
* Vite + React 18 + TypeScript (strict) + Tailwind; mobile-first app shell.
* 5-tab navigation in Uzbek (bottom bar on phones, side rail on desktop).
* Light / dark / system theme with persisted preference.
* Learn tab renders the roadmap from the API; offline indicator; API error → Uzbek messages.
* PWA: manifest, generated PNG + maskable icons, Workbox service worker
  (app-shell precache, `NetworkFirst` for roadmap API), install prompt support.
* Vitest + Testing Library tests.

**Infrastructure**
* Multi-stage Dockerfiles (backend: Maven → Temurin 17 JRE; frontend: Node → nginx).
* `docker-compose.yml` (db → backend → web) with health checks; `.env.example`.
* nginx: SPA fallback, `/api` reverse proxy, security headers, long-cache for hashed assets,
  no-cache for `sw.js`.

### Verification performed
* `mvn verify`: 13 backend tests (2 unit, 11 integration on PostgreSQL 16) — all pass.
* `npm test`: 12 frontend tests — all pass; `npm run build` type-checks and emits the SW.
* Headless Chromium (iPhone 13 profile and 1280 px desktop) against both `vite preview`
  and the Docker Compose stack behind nginx: 5 stages rendered from the API, service worker
  active, manifest valid, **offline reload shows the cached roadmap + offline banner**,
  dark mode applied, no horizontal overflow, zero console errors.
* Header audit behind nginx: CSP/nosniff/Referrer-Policy on every route, `no-cache` on
  `index.html`/`sw.js`/manifest, immutable caching on hashed assets, correct manifest MIME type.
  (This audit found and fixed two bugs: location-level `add_header` dropping security headers
  on SPA routes, and `HEAD` requests on public endpoints returning 401.)

### Not yet done / known limitations
* Home shows the real recommended routine and a first word (你好) with device TTS, but
  personal progress, Practice, AI Tutor and account screens are honest placeholders stating
  which phase delivers them — no fake data.
* Device TTS needs a Chinese voice on the device; if absent, the button is disabled and says so.
* The *build stages* of both Dockerfiles could not run in the development sandbox (its HTTPS
  proxy certificate is not trusted inside build containers, so Maven/npm downloads fail).
  The runtime stages, nginx config and Compose orchestration were verified with host-built
  artifacts. Run `docker compose up --build` once on a normal machine/CI to confirm.

## Phase 2 report

### Delivered
* **Flyway `V2__identity.sql`**: `users`, `refresh_tokens`, `user_profiles`, `user_settings`,
  `daily_goals`, with CHECK constraints mirroring API validation (see DATABASE_DESIGN §1).
* **Authentication** (`uz.hanyu.auth`): register, login, refresh (rotation + reuse detection),
  logout, logout-all, change password. Spring Security OAuth2 resource server validates HS256
  access tokens; refresh token is an HttpOnly/Secure/SameSite=Strict cookie scoped to
  `/api/v1/auth`. BCrypt cost 12. Details: SYSTEM_ARCHITECTURE §3.1.
* **Profile & settings** (`uz.hanyu.user`): `GET /api/v1/me`, `PUT /me/profile` (name, goal,
  IANA timezone, interface language — `uz` only, honestly), `PUT /me/settings` (theme, audio
  speed, show pinyin, reminder on/off, time, weekdays), `PUT /me/daily-goal` (minutes per
  activity, new words/day).
* **Rate limiting** (`uz.hanyu.ratelimit`): Bucket4j per IP / user / e-mail, `429` + `Retry-After`.
* **Frontend**: Uzbek login and registration pages (live password rules, show/hide password,
  server field errors), `AuthProvider` with silent session restore, route guards with return to
  the requested page, offline-aware session restore, profile page with all settings forms, home
  page greeting the user and showing their own daily goal, audio speed and pinyin preference.
* **Infra**: Compose requires `JWT_SECRET`; nginx overwrites `X-Forwarded-For`/`X-Real-IP`;
  `.env.example` documents the new variables.

### Verification performed
* Backend `mvn verify`: **63 tests, 0 failures** against PostgreSQL 16 — registration,
  login, refresh rotation, reuse detection, logout/logout-all, password change, `/me` CRUD and
  validation, DB constraints, rate limits, password policy, JWT config/prod secret guard.
* Frontend `vitest`: **42 tests, 0 failures** — route protection, login/registration flows and
  errors, profile forms (exact PUT bodies), API client refresh/retry/single-flight/conflict,
  i18n completeness. `tsc -b` and `vite build` clean.
* Browser end-to-end (Playwright, real backend + PostgreSQL, Pixel 7 and 1280 px): protected
  redirect → register (e-mail normalised) → cookie flags checked, no token in web storage →
  reload keeps session → daily goal and reminders persist across reload (also checked in SQL) →
  logout → wrong password error → login returns to `/profile` → logout-all revokes the other
  device → unreachable server shows the offline screen, not a logout. No horizontal scroll on
  phone. Screenshots: `docs/screenshots/phase2-*.png`.
* Docker Compose stack (db + backend + nginx): V1→V2 migration on a fresh volume, register and
  refresh through nginx, `401` without token, Compose refuses to start without `JWT_SECRET`,
  and spoofed `X-Forwarded-For` values no longer bypass the per-IP limit.
* Existing dev database migrated V1 → V2 in place without issues.

### Not yet done / known limitations
* **Reminders are stored, not delivered.** Push/notification delivery is Phase 10; the UI says so.
* **Access tokens stay valid up to 15 min** after logout or password change (refresh tokens are
  revoked immediately). A deny-list can be added if needed.
* **Rate-limit buckets are in memory** — correct for one backend instance; multiple instances
  need a shared store (Bucket4j has Redis/JDBC back-ends).
* **No e-mail verification or password reset** — both require an e-mail provider; not faked.
  Registration reveals that an e-mail is already registered (`EMAIL_TAKEN`); mitigated by the
  register rate limit.
* **No account deletion endpoint yet** (schema cascades are in place).
* Interface language is Uzbek only (the column is constrained to `uz` until a translation ships).
* Docker image *builds* still cannot pull base images in this sandbox (Docker Hub rate limit /
  proxy CA); the stack was verified by layering new artifacts onto the Phase 1 images.

## Phase 3 report

### Delivered
* **Verified content pipeline** (`content/`): lessons authored as JSON, compiled by `content/tools/build.mjs`
  into `V4__seed_beginner_course.sql`. Every word reading and English gloss must match CC-CEDICT; every
  sentence is aligned syllable-by-syllable with its characters and checked word by word; Chinese inside
  Uzbek prose and every exercise answer (pinyin, meanings, tones, spoken tone-change forms, word orders)
  is checked against verified data. Any failure stops the build. HSK 2.0/3.0 levels come from the HSK
  lists. Uzbek text ships as `DRAFT` and the app says so. Source extracts and licences are in the repo.
* **Beginner course — 12 lessons** in stage 1: pinyin and syllable structure, four tones + neutral tone,
  21 initials, finals and spelling rules, tone changes (3-3, 不, 一), greetings, introductions, numbers,
  dates and weekdays, time, questions (吗, 呢, question words, 是不是), everyday sentence structure.
  131 words (111 HSK 3.0 level 1), 72 sentences, 144 exercises covering all seven types; prerequisites
  form a DAG (lesson 12 needs 11 and 10; numbers branch after lesson 5).
* **Lesson engine** (`uz.hanyu.learning`, Flyway V3): courses, stages, lessons, sections, prerequisites,
  attempts (start/resume, position, answers, completion), server-side grading, first-answer scoring,
  per-lesson progress, vocabulary retention, next-lesson and review recommendations, weak topics,
  learning time. Six new error codes.
* **Frontend**: course overview + roadmap with real lesson states, lesson details (objectives, full readable
  content, draft notice, sources), lesson player (content → practice → assessment → finish, progress
  bar, resume), interfaces for all seven exercise types with immediate feedback and explanations, results
  page, progress dashboard, home page with next lesson and real progress, offline copies of lessons and
  "download whole stage".

### Verification performed
* Content toolchain: 11 unit tests (`node --test content/tools/*.test.mjs`) plus mutation checks — wrong
  tones, wrong glosses and a wrong tone hidden inside a sentence (高兴 *gāoxīng*) all fail the build.
* Backend `mvn verify`: **85 tests, 0 failures** against PostgreSQL (22 new: grader unit tests, content
  integrity — no solution leaks, every solution points at its own prompt, all rows verified — and the full
  lesson flow: locking, resume, retries stored, double answers refused, score 5/6 = 83 %, failed attempt
  keeps lesson locked, skip rules, malformed answers, cross-user isolation, dashboard numbers).
* Frontend `vitest`: **55 tests, 0 failures** (course, lesson, player through every exercise type, retry,
  skip, resume, locked, lost connection, results, dashboard, empty state, offline copy). Typecheck and
  production build clean.
* Browser end-to-end (Playwright, real backend + PostgreSQL, Pixel 7 + 1280 px): register → course
  (lesson 2 locked) → lesson 1 → 7 content steps → practice with a deliberate mistake, feedback and retry →
  leave mid-lesson and resume at the same step → assessment → **100 %** computed by the server → lesson 2
  unlocked → progress in PostgreSQL (`COMPLETED`, best 100, 13 answers stored, words tracked) → dashboard
  and home continue from the next lesson → lesson readable offline (device offline, and API unreachable
  with HTTP cache bypassed). Phase 2 end-to-end re-run also passes. Screenshots: `docs/screenshots/phase3-*.png`.
* Existing dev database migrated V2 → V4 in place.

### Not yet done / known limitations
* **Uzbek translations and explanations are not expert-reviewed** (all `DRAFT`, stated in the app). The
  Chinese side is machine-verified against CC-CEDICT, which itself is a community dictionary; example
  sentence *naturalness* has not been reviewed by a native teacher.
* **Audio is device TTS only** (`speechSynthesis`, zh-CN). Quality varies by device; without a Chinese voice
  listening questions can be skipped (excluded from the score). Recorded/neural audio is Phase 5.
* **Pinyin is shown in citation tones**; tone changes are taught explicitly (lesson 5) rather than written.
* **Offline: reading only.** Exercises need the server because grading and solutions are server-side;
  an offline answer queue is Phase 10.
* Only stage 1 has lessons; stages 2–5 show "being prepared". Vocabulary retention is a simple
  last-answer measure — real spaced repetition arrives in Phase 4.
* The seed migration is generated; once released it must stay immutable (corrections = new migration).
  During Phase 3 development the local dev database was recreated once after the seed changed.

