# HanYu AI course content

The beginner course is authored here as JSON and compiled into the Flyway seed migrations
`V4__seed_beginner_course.sql` (course, words, sentences, exercises) and
`V6__seed_vocabulary_categories.sql` (word categories) by `tools/build.mjs`. Released seeds are immutable:
`--check` fails if regenerating would change them, so later content changes go into new migrations.

```
content/
├── course.json            lesson order, sources, verification date
├── vocabulary.json        every word: hanzi + CC-CEDICT reading, English glosses, Uzbek meaning
├── lessons/NN-*.json      sections, example sentences, practice and assessment exercises
├── sources/               extracts of the reference sources (see licences below)
├── tools/                 build/verify script + tests (Node 20+, no dependencies)
└── VERIFICATION_REPORT.md generated — what was verified and what is still draft
```

## Commands

```bash
node content/tools/build.mjs                 # verify + regenerate V4 seed and the report
node content/tools/build.mjs --check         # verify only; fails if the seed is stale (CI)
node --test content/tools/*.test.mjs         # unit tests of the pinyin/verification library

# after adding words or sentences that are not yet in the extracts:
node content/tools/build.mjs --refresh-sources \
  --cedict cedict_1_0_ts_utf-8_mdbg.txt.gz --hsk complete.json
```

The full CC-CEDICT file comes from MDBG (also bundled in the `pycccedict` PyPI package); the
HSK file is `complete.json` from <https://github.com/drkameleon/complete-hsk-vocabulary>.

## What is verified automatically

The build fails — nothing is published — if any of these checks fails:

* **Words** — characters + numeric reading must be a CC-CEDICT entry; every English gloss must be one
  of that entry's senses; the displayed tone-mark pinyin is generated from the dictionary reading;
  HSK 2.0/3.0 levels are looked up in the HSK lists.
* **Sentences** — the pinyin is split into syllables and aligned with the characters; every pinyin
  word must be read exactly that way in CC-CEDICT (a dictionary headword may not be split up to
  borrow another reading, so 高兴 must be *gāoxìng*). Pinyin uses citation tones.
* **Prose** — every Chinese string inside an Uzbek explanation must be known Chinese, and every
  `汉字 (pīnyīn)` pair is aligned and checked like a sentence.
* **Exercises** — the correct answer is checked against verified data: pinyin options against the
  dictionary reading, meaning options against the word's Uzbek meaning, tone questions against
  the tone digits, spoken tone-change forms (你好 → *ní hǎo*, 不是 → *bú shì*, 一个 → *yí gè*) by
  applying the standard rules to the verified citation pinyin, word-order answers against the
  verified sentence. Distractors that happen to be correct are rejected.

Verified rows get `review_status = SOURCE_VERIFIED`.

## What is *not* verified (and is labelled as such)

Uzbek translations, Uzbek explanations and the naturalness of example sentences are written by
the HanYu AI team and have **not** yet been reviewed by a qualified Chinese teacher. They ship
with `uz_review_status = DRAFT`, and the app states this on every lesson. A reviewer sets
`EXPERT_REVIEWED` through a new migration once a lesson has been checked.

## Pinyin chart and tone-pair words (Phase 5)

`tools/pronunciation.mjs` builds `V8__seed_pinyin_chart.sql` from `sources/cedict-pronunciation-extract.u8`
and `sources/hsk-pronunciation-extract.json` (extracts of the same two sources):

* **Syllables:** every standard syllable that occurs in CC-CEDICT (412), split into initial and final.
* **Tone examples:** for each syllable + tone, the most basic HSK character (lowest HSK level, then
  frequency) whose **only** CC-CEDICT reading is that syllable and tone. Polyphonic characters are
  excluded, so a device voice reading the character produces exactly this sound. Glosses skip
  variant, surname and cross-reference senses. 354 syllables have at least one example; tones without
  one are shown without audio.
* **Tone-pair words:** two-character HSK words (HSK 3.0 level ≤ 3) with a single reading, without 一/不,
  up to six per combination. All 20 combinations (1–4 × 1–4 and neutral) are covered.

```bash
node content/tools/pronunciation.mjs --check
node content/tools/pronunciation.mjs --refresh-sources --cedict cedict_1_0_ts_utf-8_mdbg.txt.gz --hsk complete.json
```

## Audio

No recorded audio is bundled. The app uses the device's built-in Chinese (zh-CN) voice; if the
device has none, listening exercises can be skipped without affecting the score.

## Licences

* `sources/cedict-extract.u8` — unmodified lines from **CC-CEDICT**, © MDBG and contributors,
  [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Pinyin and English glosses in the
  database are derived from it and are shared under the same licence.
* `sources/hsk-extract.json` — from **Complete HSK Vocabulary** by Yanis Zafirópulos, MIT licence.
* `sources/pinyin-syllables.txt` — list of syllables occurring in CC-CEDICT.
* `sources/cedict-pronunciation-extract.u8`, `sources/hsk-pronunciation-extract.json` — further extracts of
  the same sources (same licences) for the pinyin chart.
