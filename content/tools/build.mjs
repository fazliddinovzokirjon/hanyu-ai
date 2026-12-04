#!/usr/bin/env node
// HanYu AI content build: verify course content against the reference sources and generate the
// Flyway seed migration + a human-readable verification report.
//
//   node content/tools/build.mjs            verify, write V4 seed + content/VERIFICATION_REPORT.md
//   node content/tools/build.mjs --check    verify only; fail if the committed seed is out of date
//   node content/tools/build.mjs --refresh-sources --cedict <cedict.txt[.gz]> --hsk <complete.json>
//                                           rebuild content/sources/* extracts from the full sources
//
// Any Chinese string that cannot be verified fails the build — nothing unverified is published
// as verified. Uzbek translations are authored and always ship as uz_review_status = DRAFT
// until a qualified reviewer approves them (see content/README.md).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { canonicalNumeric, hanChars, numericToMarked, pinyinWords, splitWord, syllableSet, tonesOf } from './lib/pinyin.mjs';
import { hskLevels, loadCedict, loadHsk } from './lib/sources.mjs';
import { hanRuns, Verifier } from './lib/verify.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REPO = resolve(ROOT, '..');
const SEED = join(REPO, 'backend/src/main/resources/db/migration/V4__seed_beginner_course.sql');
// Released seeds are immutable; later content changes go into new generated migrations.
const CATEGORY_SEED = join(REPO, 'backend/src/main/resources/db/migration/V6__seed_vocabulary_categories.sql');
const REPORT = join(ROOT, 'VERIFICATION_REPORT.md');
const SRC = join(ROOT, 'sources');

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);

const POS = ['NOUN', 'VERB', 'ADJECTIVE', 'PRONOUN', 'NUMERAL', 'MEASURE_WORD', 'ADVERB', 'PARTICLE',
  'PREPOSITION', 'CONJUNCTION', 'INTERJECTION', 'TIME_WORD', 'PROPER_NOUN', 'PHRASE'];
const TOPICS = ['PINYIN', 'INITIALS', 'FINALS', 'TONES', 'TONE_CHANGES', 'PRONUNCIATION', 'GREETINGS',
  'INTRODUCTIONS', 'NUMBERS', 'DATES', 'TIME', 'QUESTIONS', 'SENTENCE_STRUCTURE', 'VOCABULARY'];
const KINDS = ['PINYIN', 'TONES', 'PRONUNCIATION', 'VOCABULARY', 'GRAMMAR', 'DIALOGUE'];

// ---------------------------------------------------------------------------------------------
// Load content
// ---------------------------------------------------------------------------------------------

const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));
const course = readJson(join(ROOT, 'course.json'));
const vocabList = readJson(join(ROOT, 'vocabulary.json'));
const lessons = course.lessons.map((f) => ({ file: f, ...readJson(join(ROOT, 'lessons', f)) }));

const errors = [];
const fail = (where, msg) => errors.push(`${where}: ${msg}`);

// ---------------------------------------------------------------------------------------------
// Sources (extracts, or full files with --refresh-sources)
// ---------------------------------------------------------------------------------------------

let cedict, hsk, syllables;
if (flag('--refresh-sources')) {
  const cedictPath = opt('--cedict');
  const hskPath = opt('--hsk');
  if (!cedictPath || !hskPath) throw new Error('--refresh-sources needs --cedict <file> and --hsk <file>');
  cedict = loadCedict(cedictPath);
  hsk = loadHsk(hskPath);
  syllables = syllableSet([...cedict.entries.values()].flat().map((e) => e.reading));
  writeExtracts();
} else {
  cedict = loadCedict(join(SRC, 'cedict-extract.u8'));
  hsk = loadHsk(join(SRC, 'hsk-extract.json'));
  syllables = new Set(readFileSync(join(SRC, 'pinyin-syllables.txt'), 'utf8').split('\n').filter(Boolean));
}
const verifier = new Verifier(cedict, syllables);

/** Every Chinese substring (≤ 8 chars) in the content: decides which source entries to keep. */
function allChineseSubstrings() {
  const runs = new Set();
  const walk = (v) => {
    if (typeof v === 'string') hanRuns(v).forEach((r) => runs.add(r));
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(vocabList);
  walk(lessons);
  const subs = new Set();
  for (const r of runs) {
    const chars = [...r];
    for (let i = 0; i < chars.length; i++) {
      for (let j = i + 1; j <= Math.min(chars.length, i + 8); j++) subs.add(chars.slice(i, j).join(''));
    }
  }
  return subs;
}

function writeExtracts() {
  const subs = allChineseSubstrings();
  const keep = [...subs].filter((s) => cedict.lines.has(s)).sort();
  const header = cedict.header.filter((h) => !h.startsWith('#!') || /version|date|entries/.test(h));
  const lines = keep.flatMap((s) => cedict.lines.get(s));
  writeFileSync(join(SRC, 'cedict-extract.u8'), [
    ...header,
    '# ---',
    '# HanYu AI extract: only the CC-CEDICT entries whose simplified headword occurs in the course',
    '# content. Unmodified lines; licence as above (CC BY-SA 4.0).',
    ...lines,
    '',
  ].join('\n'));
  const hskKeep = hsk.data.filter((e) => subs.has(e.simplified));
  writeFileSync(join(SRC, 'hsk-extract.json'), JSON.stringify(hskKeep, null, 1) + '\n');
  writeFileSync(join(SRC, 'pinyin-syllables.txt'), [...syllables].sort().join('\n') + '\n');
  console.log(`extracts: ${lines.length} CC-CEDICT lines, ${hskKeep.length} HSK entries, ${syllables.size} syllables`);
}

// ---------------------------------------------------------------------------------------------
// Deterministic ids and shuffling
// ---------------------------------------------------------------------------------------------

function uuid(kind, key) {
  const h = createHash('sha1').update(`hanyu-ai:${kind}:${key}`).digest();
  h[6] = (h[6] & 0x0f) | 0x50; // version 5 layout
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.subarray(0, 16).toString('hex');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

function shuffled(items, seed) {
  let s = createHash('sha1').update(seed).digest().readUInt32LE(0);
  const rand = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const OPTION_IDS = 'abcdefgh';

// ---------------------------------------------------------------------------------------------
// Vocabulary
// ---------------------------------------------------------------------------------------------

const vocab = new Map(); // ref -> word
const vocabByHanzi = new Map();
for (const w of vocabList) {
  const where = `vocabulary ${w.hanzi}`;
  if (!POS.includes(w.pos)) fail(where, `unknown part of speech ${w.pos}`);
  if (!w.uz) fail(where, 'missing Uzbek meaning');
  if (!(course.vocabularyCategories ?? []).some((c) => c.code === w.category)) fail(where, `unknown category ${w.category}`);
  const v = verifier.verifyWord(w);
  v.errors.forEach((e) => fail(where, e));
  const levels = v.ok ? hskLevels(hsk, w.hanzi, v.reading) : { hsk2: null, hsk3: null, pos: [] };
  const ref = w.ref ?? w.hanzi;
  if (vocab.has(ref)) fail(where, `duplicate vocabulary ref "${ref}" (add "ref": "hanzi#reading")`);
  const word = {
    ...w,
    ref,
    id: uuid('vocabulary', `${w.hanzi}|${canonicalNumeric(w.reading)}`),
    reading: v.reading ?? w.reading,
    pinyin: v.pinyin ?? '',
    tones: v.ok ? tonesOf(v.reading) : [],
    status: v.ok ? 'SOURCE_VERIFIED' : 'DRAFT',
    hsk2: levels.hsk2,
    hsk3: levels.hsk3,
  };
  vocab.set(ref, word);
  if (!vocabByHanzi.has(w.hanzi)) vocabByHanzi.set(w.hanzi, word);
}
const wordRef = (ref, where) => {
  const w = vocab.get(ref);
  if (!w) fail(where, `unknown vocabulary ref "${ref}" (add it to content/vocabulary.json)`);
  return w;
};

// ---------------------------------------------------------------------------------------------
// Sentences (globally unique keys; defined inside lessons)
// ---------------------------------------------------------------------------------------------

const sentences = new Map();
for (const lesson of lessons) {
  for (const s of lesson.sentences ?? []) {
    const where = `${lesson.code} sentence ${s.key}`;
    if (sentences.has(s.key)) fail(where, 'duplicate sentence key');
    if (!s.uz) fail(where, 'missing Uzbek translation');
    const v = verifier.verifyText(s.hanzi, s.pinyin);
    v.errors.forEach((e) => fail(where, e));
    sentences.set(s.key, {
      ...s,
      id: uuid('sentence', s.key),
      tokens: v.tokens,
      notes: v.notes,
      status: v.ok ? 'SOURCE_VERIFIED' : 'DRAFT',
      lesson: lesson.code,
    });
  }
}
const sentenceRef = (key, where) => {
  const s = sentences.get(key);
  if (!s) fail(where, `unknown sentence "${key}"`);
  return s;
};

for (const w of vocab.values()) {
  for (const key of w.examples ?? []) {
    const s = sentenceRef(key, `vocabulary ${w.hanzi} example`);
    if (s && !s.hanzi.includes(w.hanzi)) fail(`vocabulary ${w.hanzi}`, `example "${key}" does not contain ${w.hanzi}`);
  }
}

/** Known Chinese: a verified word, a verified sentence, or splittable into CC-CEDICT headwords. */
const stripPunct = (t) => hanChars(t).join('');
const knownTexts = new Map();
for (const w of vocab.values()) knownTexts.set(w.hanzi, { hanzi: w.hanzi, pinyin: w.pinyin, reading: w.reading });
for (const s of sentences.values()) {
  knownTexts.set(stripPunct(s.hanzi), { hanzi: s.hanzi, pinyin: s.pinyin, reading: s.tokens.map((t) => t.reading).join(' ') });
}
const knownText = (text) => knownTexts.get(stripPunct(text));

/** Every Han run in prose must be verifiable; "汉字 (pīnyīn)" pairs are checked syllable by syllable. */
function checkProse(text, where) {
  if (typeof text !== 'string') return;
  const withPinyin = /([㐀-䶿一-鿿〇，。？！]+)\s*\(([^)]*[a-zA-Zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü][^)]*)\)/gu;
  let m;
  const covered = new Set();
  while ((m = withPinyin.exec(text))) {
    const v = verifier.verifyText(m[1], m[2]);
    v.errors.forEach((e) => fail(where, e));
    covered.add(m[1]);
  }
  for (const run of hanRuns(text)) {
    if ([...covered].some((c) => c.includes(run))) continue;
    if (!knownText(run) && !verifier.isKnownChinese(run)) fail(where, `unverifiable Chinese "${run}"`);
  }
}

/** Apply the standard tone-change rules to citation syllables (e.g. ["ni3","hao3"] → "ni2 hao3"). */
function spokenTones(hanzi, syl) {
  const chars = hanChars(hanzi);
  const tone = syl.map((x) => Number(x.slice(-1)));
  const out = [...tone];
  for (let i = 0; i < syl.length - 1; i++) {
    const next = tone[i + 1];
    if (chars[i] === '不' && tone[i] === 4 && next === 4) out[i] = 2;
    else if (chars[i] === '一' && tone[i] === 1) out[i] = next === 4 ? 2 : next === 5 ? 1 : 4;
    else if (tone[i] === 3 && next === 3) out[i] = 2;
  }
  return syl.map((x, i) => x.slice(0, -1) + out[i]).join(' ');
}

/** Compare a displayed pinyin string with a numeric reading (spacing/punctuation/case-insensitive). */
function samePinyin(display, reading) {
  const syl = pinyinWords(display).flatMap((w) => splitWord(w, syllables) ?? ['?']);
  return syl.join(' ') === canonicalNumeric(reading);
}

// ---------------------------------------------------------------------------------------------
// Lessons, sections, exercises
// ---------------------------------------------------------------------------------------------

const lessonCodes = new Set(lessons.map((l) => l.code));
const builtLessons = [];

for (const lesson of lessons) {
  const L = lesson.code;
  if (!KINDS.includes(lesson.kind)) fail(L, `unknown kind ${lesson.kind}`);
  if (!lesson.objectives?.length) fail(L, 'needs objectives');
  for (const p of lesson.prerequisites ?? []) if (!lessonCodes.has(p)) fail(L, `unknown prerequisite ${p}`);
  if (lesson.titleZh) {
    const v = verifier.verifyText(lesson.titleZh, lesson.titlePinyin ?? '');
    v.errors.forEach((e) => fail(`${L} title`, e));
  }
  [lesson.titleUz, lesson.summaryUz, ...lesson.objectives].forEach((t) => checkProse(t, `${L} text`));

  const words = (lesson.words ?? []).map((r) => wordRef(r, `${L} words`)).filter(Boolean);
  if (words.length === 0) fail(L, 'a lesson needs at least one vocabulary item');

  const sections = (lesson.sections ?? []).map((sec, i) => {
    const where = `${L} section ${i + 1}`;
    const body = {};
    const items = [];
    switch (sec.kind) {
      case 'TEXT':
        body.paragraphs = sec.paragraphs ?? [];
        if (sec.bullets) body.bullets = sec.bullets;
        [...body.paragraphs, ...(sec.bullets ?? [])].forEach((t) => checkProse(t, where));
        break;
      case 'TABLE':
        body.columns = sec.columns;
        body.rows = sec.rows;
        if (sec.captionUz) body.captionUz = sec.captionUz;
        if (!sec.rows?.every((r) => r.length === sec.columns.length)) fail(where, 'row length differs from columns');
        sec.rows?.flat().forEach((t) => checkProse(t, where));
        checkProse(sec.captionUz, where);
        break;
      case 'TIP':
        body.text = sec.text;
        checkProse(sec.text, where);
        break;
      case 'WORDS':
        for (const r of sec.words ?? []) {
          const w = wordRef(r, where);
          if (w) items.push({ vocabularyId: w.id });
        }
        if (!items.length) fail(where, 'WORDS section without words');
        break;
      case 'EXAMPLES':
        for (const k of sec.sentences ?? []) {
          const s = sentenceRef(k, where);
          if (s) items.push({ sentenceId: s.id });
        }
        if (!items.length) fail(where, 'EXAMPLES section without sentences');
        break;
      default:
        fail(where, `unknown section kind ${sec.kind}`);
    }
    if (sec.introUz) {
      body.introUz = sec.introUz;
      checkProse(sec.introUz, where);
    }
    return { id: uuid('section', `${L}#${i + 1}`), position: i + 1, kind: sec.kind, titleUz: sec.titleUz, body, items };
  });

  const exercises = [];
  for (const part of ['practice', 'assessment']) {
    (lesson[part] ?? []).forEach((ex, i) => {
      const key = `${L}#${part}#${i + 1}`;
      const where = `${L} ${part} ${i + 1} (${ex.type})`;
      if (!TOPICS.includes(ex.topic)) fail(where, `unknown topic ${ex.topic}`);
      const built = buildExercise(ex, key, where);
      if (!built) return;
      const linked = new Set((ex.words ?? []).map((r) => wordRef(r, where)?.id).filter(Boolean));
      // Link lesson words that occur in the exercise's Chinese text (for retention statistics).
      const zh = built.chineseText ?? '';
      for (const w of words) if (zh.includes(w.hanzi)) linked.add(w.id);
      exercises.push({
        id: uuid('exercise', key),
        part: part.toUpperCase(),
        position: i + 1,
        type: ex.type,
        topic: ex.topic,
        prompt: built.prompt,
        solution: built.solution,
        explanationUz: ex.explanationUz ?? null,
        vocabularyIds: [...linked],
      });
      checkProse(ex.explanationUz, where);
      checkProse(ex.questionUz, where);
    });
  }
  if (!exercises.some((e) => e.part === 'ASSESSMENT')) fail(L, 'needs a final assessment');
  if (!exercises.some((e) => e.part === 'PRACTICE')) fail(L, 'needs practice exercises');

  builtLessons.push({
    ...lesson,
    id: uuid('lesson', L),
    words,
    sections,
    exercises,
  });
}

function choiceOptions(texts, answerIndex, seed) {
  const opts = texts.map((text, i) => ({ text, correct: i === answerIndex }));
  const order = shuffled(opts, seed);
  const options = order.map((o, i) => ({ id: OPTION_IDS[i], text: o.text }));
  const correctId = OPTION_IDS[order.findIndex((o) => o.correct)];
  return { options, correctId };
}

function checkDistinct(texts, where) {
  if (new Set(texts).size !== texts.length) fail(where, 'duplicate options');
}

function buildExercise(ex, key, where) {
  const q = ex.questionUz;
  if (!q) fail(where, 'missing questionUz');
  switch (ex.type) {
    case 'MULTIPLE_CHOICE': {
      checkDistinct(ex.options, where);
      if (ex.answer == null || !ex.options[ex.answer]) return fail(where, 'answer index out of range');
      ex.options.forEach((o) => checkProse(o, where));
      let shown = null;
      if (ex.hanzi) {
        shown = knownText(ex.hanzi);
        if (!shown) return fail(where, `"${ex.hanzi}" is not a verified word or sentence`);
      }
      if (ex.verifyTone) {
        // Options are "1-ohang" … ; the answer must be the (single-syllable) tone of hanzi.
        const tones = tonesOf(shown.reading);
        const expected = tones[ex.verifyTone.syllable ?? 0];
        const m = /^(\d)/.exec(ex.options[ex.answer]);
        if (!m || Number(m[1]) !== expected) fail(where, `tone answer should be ${expected} for ${ex.hanzi}`);
      }
      if (ex.verifyMeaningOf) {
        const w = wordRef(ex.verifyMeaningOf, where);
        if (w && ex.options[ex.answer] !== w.uz) fail(where, `correct option should equal the Uzbek meaning of ${w.hanzi} ("${w.uz}")`);
      }
      if (ex.verifySpoken) {
        // Spoken form = citation pinyin (verified) with the 3-3, 不 and 一 tone-change rules applied.
        const v = verifier.verifyText(ex.verifySpoken.hanzi, ex.verifySpoken.pinyin);
        v.errors.forEach((e) => fail(where, e));
        const expected = spokenTones(ex.verifySpoken.hanzi, v.tokens.flatMap((t) => t.reading.split(' ')));
        const given = pinyinWords(ex.options[ex.answer]).flatMap((w) => splitWord(w, syllables) ?? ['?']).join(' ');
        if (given !== expected) fail(where, `spoken form of ${ex.verifySpoken.hanzi} should be ${expected}, option says ${given}`);
        ex.options.forEach((o, i) => {
          const g = pinyinWords(o).flatMap((w) => splitWord(w, syllables) ?? ['?']).join(' ');
          if (i !== ex.answer && g === expected) fail(where, `distractor "${o}" is also correct`);
        });
      }
      const { options, correctId } = choiceOptions(ex.options, ex.answer, key);
      return {
        prompt: { questionUz: q, ...(shown && { hanzi: shown.hanzi, pinyin: ex.showPinyin ? shown.pinyin : undefined }), options },
        solution: { optionId: correctId },
        chineseText: [shown?.hanzi, ...ex.options].join(' '),
      };
    }
    case 'PINYIN_RECOGNITION': {
      const shown = knownText(ex.hanzi);
      if (!shown) return fail(where, `"${ex.hanzi}" is not a verified word or sentence`);
      checkDistinct(ex.options, where);
      if (!samePinyin(ex.options[ex.answer] ?? '', shown.reading)) {
        fail(where, `correct option "${ex.options[ex.answer]}" ≠ verified pinyin ${shown.pinyin} of ${ex.hanzi}`);
      }
      ex.options.forEach((o, i) => {
        if (i !== ex.answer && samePinyin(o, shown.reading)) fail(where, `distractor "${o}" is also correct`);
      });
      const { options, correctId } = choiceOptions(ex.options, ex.answer, key);
      return { prompt: { questionUz: q, hanzi: shown.hanzi, options }, solution: { optionId: correctId }, chineseText: shown.hanzi };
    }
    case 'LISTENING': {
      const spoken = knownText(ex.speak);
      if (!spoken) return fail(where, `"${ex.speak}" is not a verified word or sentence`);
      checkDistinct(ex.options, where);
      const correct = ex.options[ex.answer];
      if (ex.optionsKind === 'pinyin' && !samePinyin(correct ?? '', spoken.reading)) fail(where, `"${correct}" ≠ pinyin of ${ex.speak}`);
      if (ex.optionsKind === 'hanzi' && stripPunct(correct ?? '') !== stripPunct(spoken.hanzi)) fail(where, `"${correct}" ≠ ${ex.speak}`);
      if (ex.optionsKind === 'uz' && ex.verifyMeaningOf) {
        const w = wordRef(ex.verifyMeaningOf, where);
        if (w && correct !== w.uz) fail(where, `correct option should be "${w.uz}"`);
      }
      if (!['pinyin', 'hanzi', 'uz'].includes(ex.optionsKind)) fail(where, 'optionsKind must be pinyin|hanzi|uz');
      ex.options.forEach((o) => checkProse(o, where));
      const { options, correctId } = choiceOptions(ex.options, ex.answer, key);
      return {
        prompt: { questionUz: q, speak: stripPunct(spoken.hanzi), optionsKind: ex.optionsKind, options },
        solution: { optionId: correctId },
        chineseText: spoken.hanzi,
      };
    }
    case 'MATCHING': {
      if (!ex.pairs || ex.pairs.length < 3) return fail(where, 'needs ≥ 3 pairs');
      const left = [];
      const right = [];
      ex.pairs.forEach(([l, r], i) => {
        const shown = knownText(l);
        if (!shown) fail(where, `"${l}" is not a verified word or sentence`);
        if (ex.rightKind === 'pinyin' && shown && !samePinyin(r, shown.reading)) fail(where, `"${r}" ≠ pinyin of ${l}`);
        if (ex.rightKind === 'uz' && ex.verifyMeanings) {
          const w = vocabByHanzi.get(l);
          if (w && w.uz !== r) fail(where, `"${r}" ≠ Uzbek meaning of ${l} ("${w.uz}")`);
        }
        checkProse(r, where);
        left.push({ id: `l${i + 1}`, text: l });
        right.push({ id: `r${i + 1}`, text: r });
      });
      checkDistinct(right.map((r) => r.text), where);
      checkDistinct(left.map((r) => r.text), where);
      const rightShuffled = shuffled(right, key).map((r, i) => ({ ...r, newId: `r${i + 1}` }));
      const pairs = {};
      rightShuffled.forEach((r) => {
        pairs[`l${r.id.slice(1)}`] = r.newId;
      });
      return {
        prompt: { questionUz: q, rightKind: ex.rightKind ?? 'uz', left, right: rightShuffled.map((r) => ({ id: r.newId, text: r.text })) },
        solution: { pairs },
        chineseText: left.map((l) => l.text).join(' '),
      };
    }
    case 'FILL_BLANK': {
      const s = sentenceRef(ex.sentence, where);
      if (!s) return null;
      const tok = s.tokens[ex.blank];
      if (!tok) return fail(where, `blank index ${ex.blank} out of range`);
      if (!ex.options.includes(tok.hanzi)) fail(where, `options must include the correct word ${tok.hanzi}`);
      checkDistinct(ex.options, where);
      ex.options.forEach((o) => {
        if (!knownText(o) && !verifier.isKnownChinese(o)) fail(where, `option "${o}" is not known Chinese`);
      });
      const { options, correctId } = choiceOptions(ex.options, ex.options.indexOf(tok.hanzi), key);
      return {
        prompt: {
          questionUz: q,
          hanziBefore: s.hanzi.slice(0, tok.hanziStart),
          hanziAfter: s.hanzi.slice(tok.hanziEnd),
          pinyinBefore: s.pinyin.slice(0, tok.pinyinStart),
          pinyinAfter: s.pinyin.slice(tok.pinyinEnd),
          translationUz: s.uz,
          options,
        },
        solution: { optionId: correctId },
        chineseText: s.hanzi,
      };
    }
    case 'SENTENCE_ORDER':
    case 'TRANSLATION': {
      const s = sentenceRef(ex.sentence, where);
      if (!s) return null;
      if (ex.type === 'TRANSLATION' && ex.direction === 'ZH_UZ') {
        checkDistinct(ex.options, where);
        if (ex.options[ex.answer] !== s.uz) fail(where, 'correct option must equal the sentence translation');
        const { options, correctId } = choiceOptions(ex.options, ex.answer, key);
        return {
          prompt: { questionUz: q, direction: 'ZH_UZ', hanzi: s.hanzi, pinyin: s.pinyin, options },
          solution: { optionId: correctId },
          chineseText: s.hanzi,
        };
      }
      if (ex.type === 'TRANSLATION' && ex.direction !== 'UZ_ZH') fail(where, 'direction must be UZ_ZH or ZH_UZ');
      const tokens = s.tokens.map((t) => ({ text: t.hanzi, pinyin: lowerPinyin(t) }));
      for (const d of ex.distractors ?? []) {
        if (!verifier.isKnownChinese(d)) fail(where, `distractor "${d}" is not known Chinese`);
        const dk = knownText(d);
        tokens.push({ text: d, pinyin: dk ? dk.pinyin : distractorPinyin(d, where) });
      }
      if (tokens.length < 3) fail(where, 'needs ≥ 3 tiles');
      const correct = s.tokens.map((t) => t.hanzi);
      const sequences = [correct, ...(ex.alsoAccept ?? [])];
      for (const seq of ex.alsoAccept ?? []) {
        if ([...seq].sort().join() !== [...correct].sort().join()) fail(where, `alsoAccept ${seq.join(' ')} is not a permutation`);
      }
      let order = shuffled(tokens, key);
      if (order.map((t) => t.text).join() === tokens.map((t) => t.text).join()) order = [...order.slice(1), order[0]];
      return {
        prompt: {
          questionUz: q,
          ...(ex.type === 'TRANSLATION' && { direction: 'UZ_ZH' }),
          translationUz: s.uz,
          tokens: order.map((t, i) => ({ id: `t${i + 1}`, text: t.text, pinyin: t.pinyin })),
        },
        solution: { sequences, pinyin: s.pinyin },
        chineseText: s.hanzi,
      };
    }
    default:
      fail(where, `unknown exercise type ${ex.type}`);
      return null;
  }
}

/** Token pinyin without sentence-initial capital (proper nouns keep theirs via CC-CEDICT). */
function lowerPinyin(t) {
  const proper = verifier.entries(t.hanzi).some((e) => e.canonical === t.reading && /^[A-Z]/.test(e.reading));
  return proper ? t.pinyin : t.pinyin.toLowerCase();
}

function distractorPinyin(d, where) {
  const e = verifier.entries(d);
  if (e.length !== 1) {
    fail(where, `distractor "${d}" has ${e.length} CC-CEDICT readings — add it to vocabulary.json`);
    return '';
  }
  return numericToMarked(e[0].reading).replace(/ /g, '');
}

// ---------------------------------------------------------------------------------------------
// Output
// ---------------------------------------------------------------------------------------------

if (errors.length) {
  console.error(`✘ ${errors.length} verification error(s):\n  ` + errors.join('\n  '));
  process.exit(1);
}

const sql = renderSql();
const categorySql = renderCategorySql();
const report = renderReport();
if (flag('--check')) {
  for (const [file, expected] of [[SEED, sql], [CATEGORY_SEED, categorySql]]) {
    const current = existsSync(file) ? readFileSync(file, 'utf8') : '';
    if (current !== expected) {
      console.error(`✘ ${file.replace(REPO + '/', '')} is out of date — run: node content/tools/build.mjs`);
      process.exit(1);
    }
  }
  console.log('✔ content verified; seeds up to date');
} else {
  writeFileSync(SEED, sql);
  writeFileSync(CATEGORY_SEED, categorySql);
  writeFileSync(REPORT, report);
  console.log(`✔ wrote ${SEED.replace(REPO + '/', '')} and ${REPORT.replace(REPO + '/', '')}`);
}
const ex = builtLessons.reduce((n, l) => n + l.exercises.length, 0);
console.log(`  ${builtLessons.length} lessons, ${vocab.size} words, ${sentences.size} sentences, ${ex} exercises`);

function q(v) {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') return String(v);
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  return `'${String(v).replace(/'/g, "''")}'`;
}
function j(v) {
  return `${q(JSON.stringify(v))}::jsonb`;
}

function renderSql() {
  const at = q(course.verifiedAt);
  const out = [
    '-- HanYu AI — V4: beginner course content (GENERATED — do not edit by hand)',
    '-- Source: content/ ; generator: content/tools/build.mjs ; report: content/VERIFICATION_REPORT.md',
    '-- Chinese text, pinyin and English glosses verified against CC-CEDICT (CC BY-SA 4.0);',
    '-- HSK levels from the HSK 2.0 / 3.0 word lists. Uzbek translations ship as DRAFT pending expert review.',
    '',
  ];
  out.push('INSERT INTO content_sources (code, title, url, license, version, notes) VALUES');
  out.push(course.sources.map((s) => `    (${[s.code, s.title, s.url, s.license, s.version, s.notes].map(q).join(', ')})`).join(',\n') + ';', '');

  out.push('INSERT INTO vocabulary (id, hanzi, pinyin, pinyin_numeric, tones, part_of_speech, meaning_uz, meaning_en, usage_note_uz, hsk2_level, hsk3_level, source_code, review_status, uz_review_status, verified_at) VALUES');
  out.push([...vocab.values()].map((w) => `    (${[
    q(w.id), q(w.hanzi), q(w.pinyin), q(w.reading), `ARRAY[${w.tones.join(',')}]::smallint[]`, q(w.pos), q(w.uz),
    q(w.en?.length ? w.en.join('; ') : null), q(w.noteUz ?? null), q(w.hsk2), q(w.hsk3), q('CC-CEDICT'), q(w.status), q('DRAFT'),
    w.status === 'DRAFT' ? 'NULL' : at,
  ].join(', ')})`).join(',\n') + ';', '');

  out.push('INSERT INTO sentences (id, key, hanzi, pinyin, translation_uz, source_code, review_status, uz_review_status, verification_note, verified_at) VALUES');
  out.push([...sentences.values()].map((s) => `    (${[
    q(s.id), q(s.key), q(s.hanzi), q(s.pinyin), q(s.uz), q('CC-CEDICT'), q(s.status), q('DRAFT'),
    q(s.notes.length ? s.notes.join('; ') : null), s.status === 'DRAFT' ? 'NULL' : at,
  ].join(', ')})`).join(',\n') + ';', '');

  const examples = [...vocab.values()].flatMap((w) => (w.examples ?? []).map((k, i) => `    (${q(w.id)}, ${q(sentences.get(k).id)}, ${i + 1})`));
  if (examples.length) out.push('INSERT INTO vocabulary_examples (vocabulary_id, sentence_id, position) VALUES', examples.join(',\n') + ';', '');

  for (const l of builtLessons) {
    out.push(`-- Lesson ${l.code}`);
    out.push('INSERT INTO lessons (id, stage_id, code, position, kind, title_uz, title_zh, title_pinyin, summary_uz, objectives_uz, estimated_minutes, pass_percent) VALUES');
    out.push(`    (${[q(l.id), `(SELECT id FROM learning_stages WHERE code = ${q(l.stage)})`, q(l.code), q(l.position), q(l.kind), q(l.titleUz),
      q(l.titleZh ?? null), q(l.titlePinyin ?? null), q(l.summaryUz), j(l.objectives), q(l.estimatedMinutes), q(l.passPercent ?? 70)].join(', ')});`);
    out.push('INSERT INTO lesson_vocabulary (lesson_id, vocabulary_id, position) VALUES');
    out.push(l.words.map((w, i) => `    (${q(l.id)}, ${q(w.id)}, ${i + 1})`).join(',\n') + ';');
    out.push('INSERT INTO lesson_sections (id, lesson_id, position, kind, title_uz, body) VALUES');
    out.push(l.sections.map((s) => `    (${[q(s.id), q(l.id), q(s.position), q(s.kind), q(s.titleUz), j(s.body)].join(', ')})`).join(',\n') + ';');
    const items = l.sections.flatMap((s) => s.items.map((it, i) => `    (${[q(s.id), i + 1, q(it.vocabularyId ?? null), q(it.sentenceId ?? null)].join(', ')})`));
    if (items.length) out.push('INSERT INTO lesson_section_items (section_id, position, vocabulary_id, sentence_id) VALUES', items.join(',\n') + ';');
    out.push('INSERT INTO exercises (id, lesson_id, part, position, type, topic, prompt, solution, explanation_uz) VALUES');
    out.push(l.exercises.map((e) => `    (${[q(e.id), q(l.id), q(e.part), q(e.position), q(e.type), q(e.topic), j(stripUndefined(e.prompt)), j(e.solution), q(e.explanationUz)].join(', ')})`).join(',\n') + ';');
    const ev = l.exercises.flatMap((e) => e.vocabularyIds.map((v) => `    (${q(e.id)}, ${q(v)})`));
    if (ev.length) out.push('INSERT INTO exercise_vocabulary (exercise_id, vocabulary_id) VALUES', ev.join(',\n') + ';');
    out.push('');
  }
  const prereq = builtLessons.flatMap((l) => (l.prerequisites ?? []).map((p) => `    (${q(l.id)}, ${q(builtLessons.find((x) => x.code === p).id)})`));
  if (prereq.length) out.push('INSERT INTO lesson_prerequisites (lesson_id, prerequisite_id) VALUES', prereq.join(',\n') + ';', '');
  return out.join('\n');
}

/** V6: vocabulary categories. Rows are matched by (hanzi, pinyin_numeric) — the natural key — never re-inserted. */
function renderCategorySql() {
  const out = [
    '-- HanYu AI — V6: vocabulary categories (GENERATED by content/tools/build.mjs — do not edit by hand)',
    '-- Assigns a category to every existing vocabulary row by its natural key; no vocabulary is inserted.',
    '',
    'INSERT INTO vocabulary_categories (code, position, title_uz) VALUES',
    course.vocabularyCategories.map((c, i) => `    (${q(c.code)}, ${i + 1}, ${q(c.titleUz)})`).join(',\n') + ';',
    '',
  ];
  for (const c of course.vocabularyCategories) {
    const ws = [...vocab.values()].filter((w) => w.category === c.code);
    if (!ws.length) continue;
    out.push(`UPDATE vocabulary SET category_code = ${q(c.code)} WHERE (hanzi, pinyin_numeric) IN (`);
    out.push(ws.map((w) => `    (${q(w.hanzi)}, ${q(w.reading)})`).join(',\n') + ');');
  }
  out.push('');
  return out.join('\n');
}

function stripUndefined(o) {
  return JSON.parse(JSON.stringify(o));
}

function renderReport() {
  const words = [...vocab.values()];
  const sents = [...sentences.values()];
  const charLevel = sents.filter((s) => s.notes.length);
  const lines = [
    '# Content verification report',
    '',
    `Generated by \`content/tools/build.mjs\` (verification date ${course.verifiedAt}). Do not edit by hand.`,
    '',
    '## Summary',
    '',
    '| Item | Count | Chinese side | Uzbek translation |',
    '|---|---|---|---|',
    `| Vocabulary | ${words.length} | ${words.filter((w) => w.status === 'SOURCE_VERIFIED').length} SOURCE_VERIFIED | ${words.length} DRAFT (awaiting expert review) |`,
    `| Sentences | ${sents.length} | ${sents.filter((s) => s.status === 'SOURCE_VERIFIED').length} SOURCE_VERIFIED | ${sents.length} DRAFT |`,
    `| Lessons | ${builtLessons.length} | — | explanations DRAFT |`,
    `| Exercises | ${builtLessons.reduce((n, l) => n + l.exercises.length, 0)} | Chinese in prompts/answers verified | — |`,
    '',
    '**What SOURCE_VERIFIED means.** Characters + pinyin (tone by tone) match a CC-CEDICT entry; English',
    'glosses are copied from that entry\'s senses; HSK levels come from the HSK 2.0/3.0 lists. Sentence',
    'pinyin is aligned syllable-by-syllable with the characters and every word is checked against',
    'CC-CEDICT. Pinyin is given in citation tones (tone-change rules are taught in lesson 5).',
    '',
    '**What it does not mean.** Uzbek translations, explanations and the naturalness of example',
    'sentences have not yet been reviewed by a qualified teacher; they are marked DRAFT in the database',
    'and the app says so.',
    '',
    '## Vocabulary',
    '',
    '| Hanzi | Pinyin | HSK 2.0 | HSK 3.0 | English (CC-CEDICT) | Uzbek (draft) |',
    '|---|---|---|---|---|---|',
    ...words.map((w) => `| ${w.hanzi} | ${w.pinyin} | ${w.hsk2 ?? '—'} | ${w.hsk3 ?? '—'} | ${(w.en ?? []).join('; ') || '—'} | ${w.uz} |`),
    '',
    '## Sentences verified partly character by character',
    '',
    charLevel.length
      ? charLevel.map((s) => `* ${s.hanzi} — ${s.notes.join('; ')}`).join('\n')
      : 'None: every pinyin word matched a CC-CEDICT headword or compound.',
    '',
  ];
  return lines.join('\n');
}
