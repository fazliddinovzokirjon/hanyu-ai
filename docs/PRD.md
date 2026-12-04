# HanYu AI — Product Requirements Document

> **Tagline:** Your Personal AI Chinese Teacher — *Shaxsiy AI xitoy tili ustozingiz*

## 1. Problem

Uzbek speakers who move to (or plan to live in) China have almost no Chinese learning
material in Uzbek. Existing apps teach through English or Russian, optimise for HSK test
vocabulary, and rarely train the speaking and listening skills needed to rent a flat,
see a doctor or take a taxi.

## 2. Vision

A personal AI tutor, available 24/7, that takes an **absolute beginner** to **practical
conversational independence in China**, explaining everything in **Uzbek (Latin script)**.

Primary goal: live independently in China — city navigation, shopping, food, transport,
hospitals, accommodation, everyday problem solving — without constant reliance on
translators. Secondary goal: natural, confident conversation with native speakers.

Non-goals (for v1): Traditional characters, Cantonese, handwriting stroke recognition,
exam-prep-only flows, social/community features, paid subscriptions.

## 3. Target user

| Attribute | Value |
|---|---|
| Interface language | Uzbek, Latin alphabet (oʻzbekcha) |
| Target language | Mandarin, Simplified Chinese (简体中文) + Hanyu Pinyin |
| Start level | Zero knowledge |
| Devices | iPhone, Android, Windows, macOS, tablets (installable PWA) |
| Daily time budget | ~50 min default (5 × 10 min), user-configurable |

## 4. Principles

1. Pronunciation (Pinyin + tones) before grammar.
2. Speaking and listening first; characters introduced gradually, always with Pinyin.
3. Real-life situations over abstract vocabulary lists.
4. Short Uzbek explanations; never overwhelm (≤ 7 new items per lesson step).
5. Spaced repetition for retention; adaptation to measured weaknesses.
6. **Honesty:** never claim a capability we do not have (e.g. tone scoring), never promise
   fluency in N days, never ship unverified Chinese content.

## 5. Feature scope

Legend: **MVP** = first working version; **v1.x** = following releases.

| # | Module | Scope | Release |
|---|---|---|---|
| A | Dashboard | level, today's lesson, daily goal, streak, words learned, weekly activity, *Davom etish* button | MVP |
| B | Pinyin & pronunciation | initials, finals, 4 tones + neutral, audio, tone-pair drills, listening quizzes | MVP |
| C | Vocabulary | 300 verified beginner words, flashcards, SRS with 4 grades | MVP |
| D | AI Tutor | Uzbek-speaking tutor, corrections, structured answers, memory of mistakes | MVP |
| E | Speaking practice | mic → STT → transcript + pinyin + translation + transparent feedback | MVP (basic) |
| F | Listening practice | listen & select / translate / fill gap / repeat, slow playback | v1.1 |
| G | Real-life simulations | 15 scenarios with role, goal, phrases, evaluation | MVP: 3 scenarios, v1.2: all 15 |
| H | Culture & etiquette | short cards integrated into lessons | v1.1 |
| I | Analytics | retention, activity, weak topics, weekly report, next-lesson recommendation | MVP (basic), v1.2 full |

### MVP acceptance list

1. PWA installs on iOS Safari / Android Chrome / desktop Chrome & Edge.
2. Register / login / logout with JWT; profile with goal & daily minutes.
3. Entire UI in Uzbek (no untranslated technical labels).
4. Beginner dashboard driven by real progress data.
5. Pinyin and tone lessons with audio.
6. 300 verified beginner words (see LEARNING_METHODOLOGY §6 for verification).
7. Flashcards with SRS.
8. Daily lesson plan.
9. Chinese TTS (normal & slow).
10. AI Tutor chat.
11. Basic conversational practice (≥ 3 scenarios).
12. Progress tracking.

## 6. Learning roadmap (summary)

Five stages — full detail in `LEARNING_METHODOLOGY.md`:

1. **Mutlaq boshlangʻich** — Pinyin, tones, greetings, self-introduction, numbers, time, basic questions.
2. **Kundalik muloqot** — food, shopping, prices, directions, taxi, transport, hotel, family, work, appointments.
3. **Xitoyda yashash** — renting, landlord, supermarket, delivery, hospital, bank, mobile payments, apps, emergencies.
4. **Tabiiy suhbat** — native speed, colloquialisms, opinions, explaining problems, friendships, etiquette.
5. **Oʻrta va yuqori daraja** — HSK-aligned grammar & vocabulary, reading, writing messages, authentic audio.

Milestones are measurable (e.g. "recognises all 4 tones in ≥ 80 % of minimal pairs";
"can complete the taxi scenario with ≤ 2 hints"). No time-to-fluency promises.

## 7. Key user journeys

1. **First launch:** open → welcome (Uzbek) → register → short goal survey → Stage 1 Lesson 1 (What is Chinese? Pinyin overview).
2. **Daily session:** open → dashboard shows *Bugungi dars* + due reviews → *Davom etish* → 10-min blocks → summary + streak update.
3. **Stuck on a word:** tap word → audio (normal/slow) → *AI ustozdan soʻrash* → short Uzbek explanation with examples.
4. **Scenario practice:** pick "Taksi" → read context & goal → speak/type → AI plays driver → corrections → score + phrases to review.

## 8. Non-functional requirements

| Area | Requirement |
|---|---|
| Performance | First load < 3 s on 4G; subsequent loads served from SW cache; API p95 < 300 ms (non-AI) |
| Offline | Downloaded lessons, vocabulary and audio usable offline; progress queued and synced |
| Security | BCrypt passwords, short-lived JWT access + refresh, rate limiting, no secrets in frontend or git |
| Accessibility | WCAG AA contrast, focus states, reduced-motion support, ≥ 44 px touch targets |
| Privacy | Voice recordings not stored by default; AI conversation history deletable by user |
| Cost | AI token usage metered per user with daily caps |

## 9. Success metrics

- D7 retention, weekly active learning days, average streak.
- Words in "mastered" SRS state; tone-identification accuracy trend.
- Scenario completion rate without hints.

## 10. Risks

| Risk | Mitigation |
|---|---|
| Incorrect Chinese content | Curated, source-referenced datasets; review status per item; automated pinyin/tone consistency checks |
| AI hallucination | Structured outputs, schema validation, grounding in lesson vocabulary, "uncertain" flag |
| Pronunciation scoring over-claims | Feature-flagged provider; transparent recognition-based feedback otherwise |
| iOS PWA limits (push, background sync) | Feature detection + graceful fallbacks; documented limitations |
| AI cost | Per-user quotas, caching, cheaper model for low-stakes tasks |
