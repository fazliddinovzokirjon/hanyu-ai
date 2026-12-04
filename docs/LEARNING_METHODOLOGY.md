# HanYu AI — Learning Methodology

## 1. Principles

1. **Zero assumptions.** Every concept is introduced from scratch in Uzbek.
2. **Sound before script.** Pinyin and tones come first; characters always appear with Pinyin
   until the learner switches Pinyin off (Stage 3+ default: Pinyin on tap).
3. **Comprehensible input + output.** Each lesson = listen → understand → repeat → produce.
4. **Small steps.** ≤ 7 new words per lesson block; one grammar point per lesson.
5. **Spaced repetition** for all vocabulary and key phrases.
6. **Situational.** Vocabulary chosen for survival in China, not only for HSK lists.
7. **Adaptive.** Weak tones, words and mistake categories feed the next recommendation.
8. **Honest progress.** Milestones are skill checks, not calendar promises.

## 2. Lesson anatomy (≈ 10–15 min)

| Step | Purpose | Example |
|---|---|---|
| 1. Kirish (Intro) | goal in Uzbek, real situation | "Bugun taksida manzilni aytishni oʻrganamiz." |
| 2. Tinglash | listen to model dialogue (normal + slow) | 去机场。 |
| 3. Yangi soʻzlar | ≤ 7 items, each with full word card (§5) | 去 qù — bormoq |
| 4. Talaffuz | tone focus on 1–2 tricky syllables | qù (4-ton) vs qū |
| 5. Mashq | recognition → recall → production | listen & select; build sentence; say it |
| 6. Suhbat | mini role-play with AI or scripted partner | driver asks 去哪儿？ |
| 7. Xulosa | recap + words added to SRS | |

## 3. Pinyin & tone curriculum (Stage 1)

1. What Chinese is: syllable = initial + final + tone; characters vs Pinyin.
2. Tones: 1 (ā high level), 2 (á rising), 3 (ǎ dipping/low), 4 (à falling), neutral (a).
   Uzbek-friendly descriptions (e.g. 2-ton ≈ surprised "ha?"; 4-ton ≈ firm command "bor!").
3. Simple finals: a o e i u ü.
4. Initials in groups: b p m f / d t n l / g k h / j q x / zh ch sh r / z c s / y w.
5. Compound & nasal finals: ai ei ao ou / an en ang eng ong / ia ie iao iu ian in iang ing iong / ua uo uai ui uan un uang / üe üan ün.
6. Spelling rules: y/w, ü → u after j q x y, iu/ui/un abbreviations, tone-mark placement.
7. Tone sandhi: 3+3 → 2+3 (你好 ní hǎo spoken), 不 bù → bú before 4th tone, 一 yī changes.
8. Drills: tone identification, minimal pairs (mā/má/mǎ/mà), tone pairs (20 combinations),
   initial contrasts difficult for Uzbek speakers (z/c/s vs zh/ch/sh vs j/q/x; aspiration b/p, d/t, g/k; ü).

## 4. Stages and measurable milestones

| Stage | Title (uz) | Focus | Exit milestones |
|---|---|---|---|
| 1 | Mutlaq boshlangʻich | Pinyin, tones, greetings, self-intro, numbers, dates/time, basic questions, SVO | ≥ 80 % tone ID on minimal pairs; reads any Pinyin syllable aloud; ~150 words; introduces self in 5 sentences; tells time & prices |
| 2 | Kundalik muloqot | food, shopping, prices, directions, taxi, transport, hotel, family, work, appointments | ~500 words; completes restaurant, taxi, shopping scenarios with ≤ 2 hints; understands slow dialogues ≥ 70 % |
| 3 | Xitoyda yashash | renting, landlord, supermarket, delivery, hospital/doctor, bank, mobile payments, apps, emergencies | ~1 000 words; completes hospital, apartment, bank scenarios; describes symptoms; handles an emergency call script |
| 4 | Tabiiy suhbat | native-speed listening, colloquial expressions, opinions, explaining problems, friendships, etiquette | ~1 800 words; 10-min free conversation with AI at normal speed; ≥ 70 % comprehension of natural-speed dialogues |
| 5 | Oʻrta va yuqori | HSK 4–6 aligned grammar & vocabulary, reading practical texts, writing messages, authentic audio | ~3 000+ words; reads notices/menus/contracts with dictionary support; writes WeChat-style messages |

Approximate word counts are guides, not deadlines. Progress pace depends on daily practice.

## 5. Word card (required fields)

| Field | Example |
|---|---|
| Hanzi | 你好 |
| Pinyin (tone marks) | nǐ hǎo |
| Tones | 3, 3 (spoken 2-3 — sandhi note) |
| Uzbek meaning | Salom |
| Audio | normal + slow |
| Example sentence | 你好，我叫阿里。 |
| Sentence Pinyin | Nǐ hǎo, wǒ jiào Ālǐ. |
| Sentence Uzbek | Salom, mening ismim Ali. |
| Usage context | Har qanday odam bilan salomlashishda; kattalarga 您好 (nín hǎo) hurmatliroq. |
| HSK level / category | HSK 1 / Salomlashish |

## 6. Content verification policy

Chinese content is **never generated ad hoc by an LLM and shipped**. Pipeline:

1. **Source lists:** HSK 3.0 standard (2021, levels 1–3) word lists and a curated
   survival-Chinese list (transport, health, housing).
2. **Pinyin & meaning cross-check:** CC-CEDICT (CC BY-SA 4.0) dictionary entries; an
   automated check verifies syllable validity, tone marks and that syllable count equals
   character count (except erhua noted explicitly).
3. **Uzbek translations:** written/reviewed by an Uzbek speaker; stored with `review_status`.
4. Only `VERIFIED` items are served to learners; `DRAFT` items are hidden.
5. Corrections ship as new Flyway migrations (audit trail).

## 7. Spaced repetition

SM-2 variant with four UI grades mapped to quality scores:

| UI (uz) | Grade | Effect |
|---|---|---|
| Qayta takrorlash | AGAIN | reset to learning step 1 (10 min), lapse++, ease −0.20 |
| Qiyin | HARD | interval × 1.2, ease −0.15 |
| Esladim | GOOD | interval × ease |
| Oson | EASY | interval × ease × 1.3, ease +0.15 |

Ease bounded to [1.3, 3.0]. A card is *mastered* when interval ≥ 21 days. Due cards are
prioritised in the daily plan before new words; new words per day default to 10.

## 8. Daily routine (default, editable)

| Block | Minutes |
|---|---|
| Soʻz boyligi (vocabulary/SRS) | 10 |
| Talaffuz (pronunciation) | 10 |
| Tinglash (listening) | 10 |
| Gapirish (speaking) | 10 |
| Amaliy suhbat (scenario/AI) | 10 |

## 9. Adaptation rules (Phase 9)

* Tone accuracy < 70 % in last 50 tone items → schedule tone-pair drill before new content.
* A mistake category seen ≥ 3 times in 7 days → recommend targeted grammar mini-lesson.
* SRS backlog > 50 due cards → reduce new words to 5/day.
* Scenario score < 60 → repeat with suggested phrases visible.
