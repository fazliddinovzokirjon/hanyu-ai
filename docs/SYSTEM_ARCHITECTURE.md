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
│       ├── srs/             (Phase 4) flashcards, scheduling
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
| Routing | React Router 6, 5 tabs: Bosh sahifa, Oʻrganish, Mashq, AI Ustoz, Profil; `/login`, `/register`; `/learn`, `/learn/lessons/:code` (public), `/learn/lessons/:code/play`, `/learn/results/:id`, `/progress` (protected) |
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
