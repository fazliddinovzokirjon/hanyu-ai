#!/usr/bin/env node
// HanYu AI — pinyin chart and tone-pair word bank (Phase 5).
//
//   node content/tools/pronunciation.mjs            regenerate V8 seed from the committed extracts
//   node content/tools/pronunciation.mjs --check    fail if the committed V8 seed is out of date
//   node content/tools/pronunciation.mjs --refresh-sources --cedict <cedict.txt[.gz]> --hsk <complete.json>
//                                                  re-select examples from the full sources, rewrite the extract
//
// Everything is derived from the reference sources, nothing is typed by hand:
//  * the syllable inventory = standard Hanyu Pinyin initials × finals that occur in CC-CEDICT;
//  * an example character for a syllable + tone is used only if EVERY CC-CEDICT reading of that
//    character is exactly that syllable + tone (so a device voice cannot pick another reading),
//    and the character is on an HSK list (common, displayable);
//  * tone-pair words are two-character HSK words with exactly one CC-CEDICT reading, no 一/不
//    (their tones change in speech) and tones 1–4 + 1–4 or neutral.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { canonicalNumeric, numericToMarked, tonesOf } from './lib/pinyin.mjs';
import { loadCedict, loadHsk } from './lib/sources.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REPO = resolve(ROOT, '..');
const SEED = join(REPO, 'backend/src/main/resources/db/migration/V8__seed_pinyin_chart.sql');
const CEDICT_EXTRACT = join(ROOT, 'sources/cedict-pronunciation-extract.u8');
const HSK_EXTRACT = join(ROOT, 'sources/hsk-pronunciation-extract.json');
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);

export const INITIALS = ['b', 'p', 'm', 'f', 'd', 't', 'n', 'l', 'g', 'k', 'h', 'j', 'q', 'x', 'zh', 'ch', 'sh', 'r', 'z', 'c', 's'];
export const FINALS = ['a', 'o', 'e', 'i', 'u', 'ü', 'ai', 'ei', 'ao', 'ou', 'an', 'en', 'ang', 'eng', 'ong', 'er',
  'ia', 'ie', 'iao', 'iu', 'ian', 'in', 'iang', 'ing', 'iong',
  'ua', 'uo', 'uai', 'ui', 'uan', 'un', 'uang', 'ueng', 'üe', 'üan', 'ün'];

/** Written zero-initial syllables → final. */
const ZERO = {
  a: 'a', o: 'o', e: 'e', ai: 'ai', ei: 'ei', ao: 'ao', ou: 'ou', an: 'an', en: 'en', ang: 'ang', eng: 'eng', er: 'er',
  yi: 'i', ya: 'ia', ye: 'ie', yao: 'iao', you: 'iu', yan: 'ian', yin: 'in', yang: 'iang', ying: 'ing', yong: 'iong',
  wu: 'u', wa: 'ua', wo: 'uo', wai: 'uai', wei: 'ui', wan: 'uan', wen: 'un', wang: 'uang', weng: 'ueng',
  yu: 'ü', yue: 'üe', yuan: 'üan', yun: 'ün',
};

/** In CC-CEDICT but not in the standard Hanyu Pinyin syllable table (single rare/dialect characters). */
const NON_STANDARD = new Set(['biang', 'bia', 'fiao', 'ging']);

/** Split a written syllable into [initial, final] per the standard spelling rules, or null. */
export function decompose(syl) {
  if (NON_STANDARD.has(syl)) return null;
  if (ZERO[syl]) return ['', ZERO[syl]];
  const initial = INITIALS.filter((i) => syl.startsWith(i)).sort((a, b) => b.length - a.length)[0];
  if (!initial) return null;
  let rest = syl.slice(initial.length);
  if (['j', 'q', 'x'].includes(initial)) {
    // ju/qu/xu… are written u but sound ü
    if (rest.startsWith('u')) rest = 'ü' + rest.slice(1);
    if (!rest.startsWith('i') && !rest.startsWith('ü')) return null;
  }
  return FINALS.includes(rest) ? [initial, rest] : null;
}

function selectFrom(cedict, hsk) {
  // HSK rank of single characters and words: lowest level first, then frequency.
  const rank = (simplified) => {
    const e = hsk.bySimplified.get(simplified);
    if (!e) return null;
    const levels = e.level.map((l) => Number(l.split('-')[1]) || 9);
    return { level: Math.min(...levels), freq: e.frequency ?? 99999, entry: e };
  };
  const levelOf = (e, prefix) => {
    const hits = e.level.filter((l) => l.startsWith(`${prefix}-`)).map((l) => Number(l.split('-')[1]));
    return hits.length ? Math.min(...hits) : null;
  };
  // First meaningful English sense across all entries of the reading (skips variant/surname/classifier
  // notes and senses that merely repeat the syllable, e.g. 妈 "ma").
  const SKIP = /^(variant of|old variant|archaic variant|surname|CL:|see |used in|abbr\. for|Japanese variant|\(dialect\))/;
  const gloss = (entries, syllable) => {
    // The character's own entry (traditional = simplified) first, then variant spellings.
    const ordered = [...entries].sort((a, b) => Number(b.traditional === b.simplified) - Number(a.traditional === a.simplified));
    for (const e of ordered) {
      const hit = e.senses.find((x) => !SKIP.test(x) && x.toLowerCase() !== syllable);
      if (hit) return hit;
    }
    return null;
  };

  // --- syllables and example characters ---
  const examples = new Map(); // "ma1" -> {...}
  for (const [simplified, entries] of cedict.entries) {
    if ([...simplified].length !== 1) continue;
    const readings = new Set(entries.map((e) => e.canonical));
    if (readings.size !== 1) continue; // polyphonic → a device voice might read it differently
    const reading = [...readings][0];
    const m = /^([a-zü]+)([1-4])$/.exec(reading);
    if (!m || !decompose(m[1])) continue;
    const r = rank(simplified);
    if (!r) continue; // only common (HSK) characters
    const g = gloss(entries, m[1]);
    if (!g) continue; // only variant notes: not a useful example
    const cand = { syllable: m[1], tone: Number(m[2]), hanzi: simplified, reading, level: r.level, freq: r.freq,
      gloss: g, hsk2: levelOf(r.entry, 'old'), hsk3: levelOf(r.entry, 'new') };
    const prev = examples.get(reading);
    if (!prev || cand.level < prev.level || (cand.level === prev.level && (cand.freq < prev.freq
        || (cand.freq === prev.freq && cand.hanzi < prev.hanzi)))) {
      examples.set(reading, cand);
    }
  }

  // --- tone-pair words ---
  const pairs = new Map(); // "3-5" -> [...]
  for (const e of hsk.data) {
    const w = e.simplified;
    if ([...w].length !== 2 || /[一不]/.test(w)) continue;
    const entries = cedict.entries.get(w) ?? [];
    const readings = new Set(entries.map((x) => x.canonical));
    if (readings.size !== 1) continue;
    const reading = [...readings][0];
    const t = tonesOf(reading);
    if (t.length !== 2 || t[0] > 4 || t[0] < 1) continue;
    const key = `${t[0]}-${t[1]}`;
    const level = Math.min(...e.level.map((l) => Number(l.split('-')[1]) || 9));
    if (level > 3) continue;
    const entry = entries[0];
    const g = gloss(entries, '');
    if (!g) continue;
    const list = pairs.get(key) ?? [];
    list.push({ hanzi: w, reading, tones: t, level, freq: e.frequency ?? 99999, gloss: g,
      hsk2: levelOf(e, 'old'), hsk3: levelOf(e, 'new'), display: numericToMarked(entry.reading) });
    pairs.set(key, list);
  }
  const PER_PAIR = 6;
  const words = [];
  for (const [key, list] of [...pairs].sort()) {
    list.sort((a, b) => a.level - b.level || a.freq - b.freq || (a.hanzi < b.hanzi ? -1 : 1));
    words.push(...list.slice(0, PER_PAIR).map((x) => ({ ...x, pair: key })));
  }
  return { examples: [...examples.values()].sort((a, b) => (a.reading < b.reading ? -1 : 1)), words };
}

// ---------------------------------------------------------------------------------------------

let cedict;
let hsk;
if (flag('--refresh-sources')) {
  cedict = loadCedict(opt('--cedict'));
  hsk = loadHsk(opt('--hsk'));
  const { examples, words } = selectFrom(cedict, hsk);
  const keep = new Set([...examples.map((e) => e.hanzi), ...words.map((w) => w.hanzi)]);
  const header = cedict.header.filter((h) => !h.startsWith('#!') || /version|date/.test(h));
  writeFileSync(CEDICT_EXTRACT, [...header, '# ---',
    '# HanYu AI pronunciation extract: every CC-CEDICT entry of the characters/words used in the pinyin',
    '# chart and tone-pair drills (all readings, so the "single reading" rule can be re-checked).',
    ...[...keep].sort().flatMap((s) => cedict.lines.get(s)), ''].join('\n'));
  writeFileSync(HSK_EXTRACT, JSON.stringify(hsk.data.filter((e) => keep.has(e.simplified)), null, 1) + '\n');
}
cedict = loadCedict(CEDICT_EXTRACT);
hsk = loadHsk(HSK_EXTRACT);
const { examples, words } = selectFrom(cedict, hsk);

// The extract must reproduce exactly the same selection (guards against silent edits).
const errors = [];
for (const e of examples) {
  const readings = new Set((cedict.entries.get(e.hanzi) ?? []).map((x) => x.canonical));
  if (readings.size !== 1 || !readings.has(e.reading)) errors.push(`${e.hanzi} is not monophonic ${e.reading}`);
}
// Chart rows: every standard syllable that occurs in CC-CEDICT (with or without an example character).
const syllables = readFileSync(join(ROOT, 'sources/pinyin-syllables.txt'), 'utf8').split('\n')
  .filter((x) => x && decompose(x)).sort();
const withExamples = new Set(examples.map((e) => e.syllable));
if (withExamples.size < 300) errors.push(`only ${withExamples.size} syllables have examples`);
for (const e of examples) if (!syllables.includes(e.syllable)) errors.push(`example syllable ${e.syllable} not in the inventory`);
const pairKeys = new Set(words.map((w) => w.pair));
for (let a = 1; a <= 4; a++) for (let b = 1; b <= 5; b++) if (!pairKeys.has(`${a}-${b}`)) errors.push(`no words for tone pair ${a}-${b}`);
if (errors.length) {
  console.error('✘ ' + errors.join('\n  '));
  process.exit(1);
}

const q = (v) => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const out = [
  '-- HanYu AI — V8: pinyin chart and tone-pair words (GENERATED by content/tools/pronunciation.mjs — do not edit)',
  '-- Source: CC-CEDICT (CC BY-SA 4.0) + HSK lists (MIT); selection rules in the generator header.',
  '',
  'INSERT INTO pinyin_syllables (syllable, initial, final) VALUES',
  syllables.map((s) => {
    const [i, f] = decompose(s);
    return `    (${q(s)}, ${q(i)}, ${q(f)})`;
  }).join(',\n') + ';',
  '',
  'INSERT INTO pinyin_tone_examples (syllable, tone, pinyin, pinyin_numeric, hanzi, gloss_en, hsk2_level, hsk3_level) VALUES',
  examples.map((e) => `    (${[q(e.syllable), e.tone, q(numericToMarked(e.reading)), q(e.reading), q(e.hanzi), q(e.gloss),
    q(e.hsk2), q(e.hsk3)].join(', ')})`).join(',\n') + ';',
  '',
  'INSERT INTO tone_pair_words (hanzi, pinyin, pinyin_numeric, tone1, tone2, gloss_en, hsk2_level, hsk3_level) VALUES',
  words.map((w) => `    (${[q(w.hanzi), q(w.display),
    q(canonicalNumeric(w.reading)), w.tones[0], w.tones[1], q(w.gloss), q(w.hsk2), q(w.hsk3)].join(', ')})`).join(',\n') + ';',
  '',
].join('\n');

if (flag('--check')) {
  if (!existsSync(SEED) || readFileSync(SEED, 'utf8') !== out) {
    console.error('✘ V8 seed is out of date — run: node content/tools/pronunciation.mjs');
    process.exit(1);
  }
  console.log('✔ pronunciation data verified; V8 seed up to date');
} else {
  writeFileSync(SEED, out);
  console.log('✔ wrote ' + SEED.replace(REPO + '/', ''));
}
console.log(`  ${syllables.length} syllables (${withExamples.size} with audio examples), ${examples.length} syllable+tone examples, ${words.length} tone-pair words (${pairKeys.size} pairs)`);
