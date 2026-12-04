// Loaders for the reference sources used to verify course content.
//
//  * CC-CEDICT (MDBG), CC BY-SA 4.0 — characters, pinyin readings and English glosses.
//  * Complete HSK Vocabulary (drkameleon, MIT) — HSK 2.0 ("old-N") and HSK 3.0 ("new-N") levels.
//
// The repository keeps small *extracts* (only entries whose headword occurs in the course
// text) under content/sources/. `build.mjs --refresh-sources` regenerates them from the full files.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { canonicalNumeric } from './pinyin.mjs';

const CEDICT_LINE = /^(\S+) (\S+) \[([^\]]+)\] \/(.*)\/$/;

/** Returns { entries: Map<simplified, Entry[]>, header: string[], lines: Map<simplified, string[]> }. */
export function loadCedict(path) {
  let raw = readFileSync(path);
  if (path.endsWith('.gz')) raw = gunzipSync(raw);
  const entries = new Map();
  const lines = new Map();
  const header = [];
  for (const line of raw.toString('utf8').split('\n')) {
    if (line.startsWith('#')) {
      header.push(line);
      continue;
    }
    const m = CEDICT_LINE.exec(line.trim());
    if (!m) continue;
    const [, traditional, simplified, reading, defs] = m;
    const entry = { traditional, simplified, reading, canonical: canonicalNumeric(reading), senses: defs.split('/') };
    if (!entries.has(simplified)) {
      entries.set(simplified, []);
      lines.set(simplified, []);
    }
    entries.get(simplified).push(entry);
    lines.get(simplified).push(line.trim());
  }
  return { entries, header, lines };
}

/** Accepts the full complete.json (array) or our extract (same shape, fewer entries). */
export function loadHsk(path) {
  const data = JSON.parse(readFileSync(path, 'utf8'));
  const bySimplified = new Map();
  for (const e of data) bySimplified.set(e.simplified, e);
  return { data, bySimplified };
}

/** HSK levels for a word + reading, e.g. { hsk2: 1, hsk3: 1 } (null when not listed). */
export function hskLevels(hsk, hanzi, reading) {
  const e = hsk.bySimplified.get(hanzi);
  if (!e) return { hsk2: null, hsk3: null, pos: [] };
  const canon = canonicalNumeric(reading);
  const formMatches = e.forms.some((f) => canonicalNumeric(f.transcriptions.numeric) === canon);
  if (!formMatches) return { hsk2: null, hsk3: null, pos: [] };
  const level = (prefix) => {
    const hits = e.level.filter((l) => l.startsWith(`${prefix}-`)).map((l) => Number(l.split('-')[1]));
    return hits.length ? Math.min(...hits) : null;
  };
  return { hsk2: level('old'), hsk3: level('new'), pos: e.pos ?? [] };
}

/** All sense strings of an entry, both whole ("/a; b/") and split on ";". */
export function senseSet(entry) {
  const out = new Set();
  for (const s of entry.senses) {
    out.add(s.trim());
    for (const part of s.split(';')) out.add(part.trim());
  }
  return out;
}
