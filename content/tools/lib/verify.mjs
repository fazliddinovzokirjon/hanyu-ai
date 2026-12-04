// Verification of Chinese text against CC-CEDICT. Pure functions over loaded sources.
import { canonicalNumeric, HAN, hanChars, numericToMarked, pinyinWordSpans, splitWord } from './pinyin.mjs';
import { senseSet } from './sources.mjs';

/** Characters allowed in Chinese text besides Han characters (Chinese punctuation). */
const CN_PUNCT = /^[，。？！、：；“”（）…\s]$/u;

export class Verifier {
  constructor(cedict, syllables) {
    this.cedict = cedict;
    this.syllables = syllables;
  }

  entries(hanzi) {
    return this.cedict.entries.get(hanzi) ?? [];
  }

  /** Vocabulary item: hanzi + numeric reading must be a CC-CEDICT entry; glosses must be its senses. */
  verifyWord(word) {
    const errors = [];
    const canon = canonicalNumeric(word.reading);
    const matches = this.entries(word.hanzi).filter((e) => e.canonical === canon);
    if (matches.length === 0) {
      const known = this.entries(word.hanzi).map((e) => e.reading).join(', ') || 'no entry';
      errors.push(`${word.hanzi} [${word.reading}] not in CC-CEDICT (CC-CEDICT has: ${known})`);
      return { ok: false, errors };
    }
    const senses = new Set(matches.flatMap((e) => [...senseSet(e)]));
    for (const en of word.en ?? []) {
      if (!senses.has(en)) errors.push(`${word.hanzi}: English gloss "${en}" is not a CC-CEDICT sense of [${word.reading}]`);
    }
    // Proper nouns are capitalised in CC-CEDICT; keep that in the displayed pinyin.
    // Prefer the entry with exactly the authored spelling: 马 ma3 (horse), not Ma3 (surname).
    // Tones and syllables are identical (canonical match); only capitalisation may differ, e.g. weekdays
    // are lower-case in pinyin orthography (GB/T 16159) but capitalised in CC-CEDICT.
    const reading = matches.find((e) => e.reading === word.reading)?.reading ?? word.reading;
    return { ok: errors.length === 0, errors, reading, pinyin: numericToMarked(reading) };
  }

  /**
   * Chinese text + displayed pinyin (words separated by spaces, tone marks).
   * Aligns syllables to characters and checks every pinyin word against CC-CEDICT:
   *   word     — the slice is a CC-CEDICT headword with exactly this reading
   *   compound — the slice splits into CC-CEDICT headwords whose readings match
   *   char     — fallback: each character has this reading in CC-CEDICT (noted in the report)
   */
  verifyText(hanzi, pinyin) {
    const errors = [];
    const notes = [];
    for (const ch of hanzi) {
      if (!HAN.test(ch) && !CN_PUNCT.test(ch)) errors.push(`"${hanzi}": unexpected character "${ch}"`);
    }
    // Han characters with their offsets in the original string (punctuation is skipped).
    const han = [...hanzi].map((c, i) => ({ c, i })).filter((x) => HAN.test(x.c));
    const offsets = [];
    let pos = 0;
    for (const ch of hanzi) {
      if (HAN.test(ch)) offsets.push(pos);
      pos += ch.length;
    }
    const chars = han.map((x) => x.c);
    const split = [];
    for (const w of pinyinWordSpans(pinyin)) {
      const syl = splitWord(w.text, this.syllables);
      if (!syl) {
        errors.push(`"${pinyin}": cannot split "${w.text}" into pinyin syllables`);
        return { ok: false, errors, notes, tokens: [] };
      }
      split.push({ word: w.text, span: w, syl });
    }
    const total = split.reduce((n, s) => n + s.syl.length, 0);
    if (total !== chars.length) {
      errors.push(`"${hanzi}" has ${chars.length} characters but "${pinyin}" has ${total} syllables`);
      return { ok: false, errors, notes, tokens: [] };
    }
    const tokens = [];
    let i = 0;
    for (const { word, span, syl } of split) {
      const slice = chars.slice(i, i + syl.length).join('');
      const hanziStart = offsets[i];
      const hanziEnd = offsets[i + syl.length - 1] + chars[i + syl.length - 1].length;
      i += syl.length;
      const reading = syl.join(' ');
      const level = this.checkSlice(slice, syl);
      if (!level) errors.push(`"${slice}" is not read "${word}" (${reading}) in CC-CEDICT`);
      else if (level === 'char') notes.push(`${slice} (${word}) verified character by character`);
      tokens.push({ hanzi: slice, pinyin: word, reading, level, hanziStart, hanziEnd, pinyinStart: span.start, pinyinEnd: span.end });
    }
    return { ok: errors.length === 0, errors, notes, tokens };
  }

  checkSlice(slice, syl) {
    const canon = syl.join(' ');
    if (this.entries(slice).some((e) => e.canonical === canon)) return 'word';
    // A known multi-character headword must be read as the dictionary says — no splitting it
    // into characters to find another reading (高兴 gāoxìng must not pass as gāo + xīng).
    if ([...slice].length > 1 && this.entries(slice).length > 0) return null;
    if (this.segment(slice, syl)) return 'compound';
    const chars = [...slice];
    if (chars.every((c, k) => this.entries(c).some((e) => e.canonical === syl[k]))) return 'char';
    return null;
  }

  /** Can slice be split into ≥2 CC-CEDICT words whose readings match syl? */
  segment(slice, syl) {
    const chars = [...slice];
    const n = chars.length;
    const ok = new Array(n + 1).fill(false);
    ok[0] = true;
    for (let end = 1; end <= n; end++) {
      for (let start = 0; start < end && !ok[end]; start++) {
        if (!ok[start] || (start === 0 && end === n)) continue;
        const part = chars.slice(start, end).join('');
        const canon = syl.slice(start, end).join(' ');
        if (this.entries(part).some((e) => e.canonical === canon)) ok[end] = true;
      }
    }
    return n > 1 && ok[n];
  }

  /** Chinese without pinyin (e.g. distractor tiles): must split fully into CC-CEDICT headwords. */
  isKnownChinese(text) {
    const chars = hanChars(text);
    if (chars.length === 0) return false;
    const n = chars.length;
    const ok = new Array(n + 1).fill(false);
    ok[0] = true;
    for (let end = 1; end <= n; end++) {
      for (let start = 0; start < end && !ok[end]; start++) {
        if (ok[start] && this.entries(chars.slice(start, end).join('')).length > 0) ok[end] = true;
      }
    }
    return ok[n];
  }
}

/** All runs of Han characters in a string. */
export function hanRuns(text) {
  return text.match(/[㐀-䶿一-鿿〇]+/gu) ?? [];
}
