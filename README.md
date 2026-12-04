# HanYu AI 汉语

**Shaxsiy AI xitoy tili ustozingiz** — a personal AI Chinese teacher for Uzbek speakers,
from zero knowledge to practical independence in China.

Installable PWA (React + TypeScript + Vite + Tailwind) on top of a Spring Boot 3 / Java 17 /
PostgreSQL API. See `docs/` for the product, architecture and learning design.

| Document | Contents |
|---|---|
| [PRD](docs/PRD.md) | vision, scope, MVP acceptance list, risks |
| [System architecture](docs/SYSTEM_ARCHITECTURE.md) | components, layout, security, deployment |
| [Database design](docs/DATABASE_DESIGN.md) | entities, conventions, migration plan |
| [AI architecture](docs/AI_ARCHITECTURE.md) | provider abstraction, structured outputs, speech |
| [Learning methodology](docs/LEARNING_METHODOLOGY.md) | stages, milestones, SRS, content verification |
| [Development roadmap](docs/DEVELOPMENT_ROADMAP.md) | phases and current status |

## Quick start (Docker)

```bash
cp .env.example .env          # set POSTGRES_PASSWORD and JWT_SECRET (openssl rand -base64 48)
docker compose up --build
open http://localhost:8081
```

## Local development

Requirements: Java 17+, Maven 3.9+, Node 20+, PostgreSQL 16.

```bash
# database (once)
createuser -P hanyu            # password: hanyu  (dev only)
createdb -O hanyu hanyu
createdb -O hanyu hanyu_test   # used by integration tests

# backend  → http://localhost:8080
cd backend && mvn spring-boot:run

# frontend → http://localhost:5173  (proxies /api to :8080)
cd frontend && npm install && npm run dev
```

### Course content

Lessons are authored in `content/` and compiled into the Flyway seed `V4__seed_beginner_course.sql`.
Every Chinese word, sentence and exercise answer is verified against CC-CEDICT and the HSK lists;
Uzbek translations are marked as drafts until an expert reviews them. See [content/README.md](content/README.md)
and the generated [verification report](content/VERIFICATION_REPORT.md).

```bash
node content/tools/build.mjs           # verify + regenerate the seed
node content/tools/build.mjs --check   # CI: verify, fail if the seed is stale
node --test content/tools/*.test.mjs   # verifier unit tests
```

### Pinyin chart and tone trainer

`content/tools/pronunciation.mjs` generates `V8__seed_pinyin_chart.sql` from the same CC-CEDICT and HSK
extracts: the full syllable inventory, one example character per syllable + tone (only characters with a
single dictionary reading, so the device voice says exactly that tone) and 120 two-syllable words covering
all 20 tone combinations.

```bash
node content/tools/pronunciation.mjs          # verify + regenerate V8
node content/tools/pronunciation.mjs --check  # CI: fail if V8 is stale
```

Tone drills send each question as an encrypted, user-bound token, so the answer is never in the
response; see [System architecture §3.4](docs/SYSTEM_ARCHITECTURE.md#34-pinyin-chart--tone-trainer-phase-5).

### Spaced repetition

Vocabulary reviews use **FSRS-6**, ported from py-fsrs 6.3.4 and checked against reference vectors
(`backend/src/test/resources/fsrs/`; regenerate with `generate_reference.py`). Settings live under
`hanyu.srs.*` (desired retention, learning steps, day start hour, fuzz). See
[System architecture §3.3](docs/SYSTEM_ARCHITECTURE.md#33-vocabulary--spaced-repetition-phase-4).

### Tests

```bash
cd backend  && mvn verify      # unit + integration tests against PostgreSQL (TEST_DB_URL to override)
cd frontend && npm test        # Vitest + Testing Library
cd frontend && npm run build   # type-check + production build + service worker
```

### Configuration

| Variable | Used by | Default (dev) |
|---|---|---|
| `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` | backend | `jdbc:postgresql://localhost:5432/hanyu`, `hanyu`, `hanyu` |
| `CORS_ALLOWED_ORIGINS` | backend | `http://localhost:5173,http://localhost:4173` |
| `SPRING_PROFILES_ACTIVE=prod` | backend | requires all DB/CORS vars and `JWT_SECRET`, no defaults |
| `JWT_SECRET` | backend | base64, ≥ 32 bytes. Dev without it: random per-start key (sessions end on restart, logged as WARN). **Required in prod.** |
| `REFRESH_COOKIE_SECURE` | backend | `true` (browsers accept Secure cookies on `http://localhost`; `false` only for plain-HTTP LAN testing) |
| `RATE_LIMIT_ENABLED` | backend | `true` |
| `BCRYPT_STRENGTH` | backend | `12` (tests use 4) |
| `TEST_DB_URL` / `TEST_DB_USERNAME` / `TEST_DB_PASSWORD` | backend tests | `…/hanyu_test`, `hanyu`, `hanyu` |
| `VITE_API_BASE_URL` | frontend build | empty (same origin) |
| `VITE_DEV_API_TARGET` | Vite dev proxy | `http://localhost:8080` |

Secrets are only ever read from the environment; `.env` is git-ignored.

## API

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/api/v1/system/health` | public | status, DB connectivity, version |
| GET | `/api/v1/stages` | public | 5-stage learning roadmap (Uzbek) |
| GET | `/api/v1/stages/{code}` | public | one stage |
| GET | `/actuator/health` | public | liveness/readiness for orchestration |
| POST | `/api/v1/auth/register` | public | create account → 201, access token + refresh cookie |
| POST | `/api/v1/auth/login` | public | e-mail + password → access token + refresh cookie |
| POST | `/api/v1/auth/refresh` | refresh cookie | rotate refresh token, new access token |
| POST | `/api/v1/auth/logout` | refresh cookie | revoke this session (204, idempotent) |
| POST | `/api/v1/auth/logout-all` | bearer | revoke every session of the user |
| GET | `/api/v1/me` | bearer | account, profile, settings, daily goal |
| PUT | `/api/v1/me/profile` | bearer | name, interface language (`uz`), timezone, learning goal |
| PUT | `/api/v1/me/settings` | bearer | theme, audio speed, pinyin, reminder preferences |
| PUT | `/api/v1/me/daily-goal` | bearer | minutes per activity (total 5–300), new words per day |
| PUT | `/api/v1/me/password` | bearer | change password; revokes all sessions, starts a new one |
| GET | `/api/v1/courses`, `/api/v1/courses/{code}` | public | course, stages, lessons, prerequisites |
| GET | `/api/v1/lessons/{code}` | public | objectives, Uzbek explanations, verified words/sentences, exercise prompts (no solutions) |
| POST | `/api/v1/lessons/{code}/attempts` | bearer | start (201) or resume (200) an attempt; 409 `LESSON_LOCKED` |
| PUT | `/api/v1/lesson-attempts/{id}/position` | bearer | save step + active time |
| POST | `/api/v1/lesson-attempts/{id}/answers` | bearer | grade and store an answer |
| POST | `/api/v1/lesson-attempts/{id}/complete` | bearer | server-computed score, updates progress |
| GET | `/api/v1/lesson-attempts/{id}`, `…/result` | bearer | attempt state / result |
| GET | `/api/v1/progress/courses/{code}`, `/api/v1/progress/summary` | bearer | lesson states, next lesson, scores, weak topics, time, vocabulary retention |
| GET | `/api/v1/vocabulary?q=&category=&hsk=`, `/api/v1/vocabulary/all`, `/categories`, `/{id}` | public | dictionary search (characters, pinyin with/without tones, Uzbek, English) |
| GET | `/api/v1/srs/queue?mode=DAILY\|DIFFICULT`, `/api/v1/srs/cards?ids=` | bearer | today's cards (due + new up to the daily goal) with interval previews |
| POST | `/api/v1/srs/reviews` | bearer | rate a card (AGAIN/HARD/GOOD/EASY); FSRS-6 schedules it; idempotent by `clientReviewId` |
| POST | `/api/v1/srs/sessions`, `/api/v1/srs/sessions/{id}/finish` | bearer | review sessions |
| PUT | `/api/v1/srs/words/{id}/difficult` | bearer | mark/unmark a word as difficult |
| GET | `/api/v1/srs/progress`, `/api/v1/srs/stats`, `/api/v1/srs/streak` | bearer | per-word state, true retention, forecast, history, streak |
| GET | `/api/v1/pinyin/chart`, `/api/v1/pinyin/tone-pairs` | public | pinyin chart (initials × finals, verified example per tone), tone-pair word bank |
| GET | `/api/v1/tones/drill?type=TONE_ID\|MINIMAL_PAIR\|TONE_PAIR\|PINYIN_DICTATION&count=` | bearer | listening questions (sealed tokens, no answers), weighted towards weak tones |
| POST | `/api/v1/tones/answers` | bearer | grade one question (once per item); counts towards the streak |
| GET | `/api/v1/tones/stats` | bearer | accuracy by tone/type/pair, confusion matrix, minimal-pair milestone |

Errors use RFC 7807 with a stable `code` (e.g. `NOT_FOUND`, `INVALID_CREDENTIALS`,
`EMAIL_TAKEN`, `RATE_LIMITED`) and `requestId`; the frontend maps codes to Uzbek messages.
`429` responses carry `Retry-After`. Authentication details: [System architecture §3.1](docs/SYSTEM_ARCHITECTURE.md#31-authentication--sessions-phase-2).

The backend port (8080) must only be reachable through the bundled nginx (or another proxy
that **overwrites** `X-Forwarded-For`): per-IP rate limits trust that header.
