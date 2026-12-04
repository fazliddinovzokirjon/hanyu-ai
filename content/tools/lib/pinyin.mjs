// Pinyin utilities: tone-mark <-> numeric conversion and syllable splitting.
// No dependencies; used by build.mjs and its tests (node --test content/tools).

const MARKS = {
  a: ['ā', 'á', 'ǎ', 'à'],
  e: ['ē', 'é', 'ě', 'è'],
  i: ['ī', 'í', 'ǐ', 'ì'],
  o: ['ō', 'ó', 'ǒ', 'ò'],
  u: ['ū', 'ú', 'ǔ', 'ù'],
  ü: ['ǖ', 'ǘ', 'ǚ', 'ǜ'],
};

/** Marked vowel -> [plain vowel, tone]. Uppercase handled by lower-casing first. */
const UNMARK = new Map();
for (const [v, list] of Object.entries(MARKS)) list.forEach((m, i) => UNMARK.set(m, [v, i + 1]));

/** CC-CEDICT writes ü as "u:" (and some sources as "v"). */
export function normalizeU(s) {
  return s.replace(/u:/g, 'ü').replace(/U:/g, 'Ü').replace(/v/g, 'ü').replace(/V/g, 'Ü');
}

/** "xie4" -> "xiè", "lu:3" -> "lǚ", "ma5" -> "ma". Keeps leading capital. */
export function numericSyllableToMarked(syllable) {
  const m = /^([A-Za-zü:]+)([1-5])$/.exec(syllable.trim());
  if (!m) throw new Error(`Not a numeric pinyin syllable: "${syllable}"`);
  const capital = m[1][0] !== m[1][0].toLowerCase();
  const base = normalizeU(m[1].toLowerCase());
  const tone = Number(m[2]);
  let out = base;
  if (tone !== 5) {
    let idx;
    if (base.includes('a')) idx = base.indexOf('a');
    else if (base.includes('e')) idx = base.indexOf('e');
    else if (base.includes('ou')) idx = base.indexOf('o');
    else {
      idx = -1;
      for (let i = base.length - 1; i >= 0; i--) if ('iouü'.includes(base[i])) { idx = i; break; }
    }
    if (idx < 0) throw new Error(`No vowel to mark in "${syllable}"`);
    out = base.slice(0, idx) + MARKS[base[idx]][tone - 1] + base.slice(idx + 1);
  }
  return capital ? out[0].toUpperCase() + out.slice(1) : out;
}

/** "ni3 hao3" -> "nǐ hǎo" (syllables space separated, as in CC-CEDICT). */
export function numericToMarked(reading) {
  return reading.trim().split(/\s+/).map(numericSyllableToMarked).join(' ');
}

/** Parse one marked syllable: "xiè" -> { base: "xie", tone: 4 }, "ma" -> tone 5. */
export function parseMarkedSyllable(s) {
  let tone = 5;
  let base = '';
  for (const ch of normalizeU(s.toLowerCase())) {
    const hit = UNMARK.get(ch);
    if (hit) {
      if (tone !== 5) throw new Error(`Two tone marks in "${s}"`);
      tone = hit[1];
      base += hit[0];
    } else base += ch;
  }
  return { base, tone };
}

/** Build the set of valid toneless syllables from numeric readings (e.g. all of CC-CEDICT). */
export function syllableSet(readings) {
  const set = new Set();
  for (const r of readings) {
    for (const syl of r.split(/\s+/)) {
      const m = /^([a-zü:]+)[1-5]$/i.exec(syl);
      if (m) set.add(normalizeU(m[1].toLowerCase()));
    }
  }
  set.delete('r'); // erhua is not used in this course
  set.delete('xx');
  return set;
}

/**
 * Split one marked pinyin word ("Zhōngguó", "xièxie", "Xī'ān") into numeric syllables
 * ["zhong1","guo2"]. Each syllable carries at most one tone mark; unmarked = neutral (5).
 * Returns null when no split into valid syllables exists.
 */
export function splitWord(word, valid) {
  const parts = word.split(/['’]/).filter(Boolean);
  const out = [];
  for (const part of parts) {
    const res = splitPart(part, valid);
    if (!res) return null;
    out.push(...res);
  }
  return out;
}

function splitPart(part, valid) {
  // Work on characters, remembering which positions carry a tone mark.
  const chars = [];
  for (const ch of normalizeU(part.toLowerCase())) {
    const hit = UNMARK.get(ch);
    chars.push(hit ? { c: hit[0], tone: hit[1] } : { c: ch, tone: 0 });
  }
  const n = chars.length;
  const memo = new Map();
  const solve = (i) => {
    if (i === n) return [];
    if (memo.has(i)) return memo.get(i);
    let result = null;
    // Longest match first; syllables are at most 6 letters (e.g. "zhuang", "chuang").
    for (let len = Math.min(6, n - i); len >= 1 && !result; len--) {
      const slice = chars.slice(i, i + len);
      const base = slice.map((x) => x.c).join('');
      if (!valid.has(base)) continue;
      const tones = slice.filter((x) => x.tone).map((x) => x.tone);
      if (tones.length > 1) continue;
      const rest = solve(i + len);
      if (rest) result = [`${base}${tones[0] ?? 5}`, ...rest];
    }
    memo.set(i, result);
    return result;
  };
  return solve(0);
}

/** Canonical comparison form of a numeric reading: lower-case, ü, single spaces. */
export function canonicalNumeric(reading) {
  return normalizeU(reading.toLowerCase()).trim().split(/\s+/).join(' ');
}

/** Tone numbers of a numeric reading: "xie4 xie5" -> [4, 5]. */
export function tonesOf(reading) {
  return reading.trim().split(/\s+/).map((s) => Number(s.slice(-1)));
}

// Chinese characters counted as syllables (CJK Unified Ideographs + ext. A + 〇).
export const HAN = /[\u3400-\u4dbf\u4e00-\u9fff\u3007]/u;
export const HAN_G = /[\u3400-\u4dbf\u4e00-\u9fff\u3007]/gu;

export function hanChars(text) {
  return [...text].filter((c) => HAN.test(c));
}

/** Tokens of a displayed pinyin sentence: words separated by spaces, punctuation dropped. */
export function pinyinWords(pinyin) {
  return pinyinWordSpans(pinyin).map((w) => w.text);
}

/** Pinyin words with their [start, end) offsets in the original string. */
export function pinyinWordSpans(pinyin) {
  return [...pinyin.matchAll(/[^\s.,!?;:"“”‘…。，！？；：、()（）—–-]+/g)].map((m) => ({
    text: m[0],
    start: m.index,
    end: m.index + m[0].length,
  }));
}
