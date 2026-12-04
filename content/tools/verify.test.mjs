// Run: node --test content/tools/*.test.mjs
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { syllableSet } from './lib/pinyin.mjs';
import { loadCedict } from './lib/sources.mjs';
import { Verifier } from './lib/verify.mjs';

const FIXTURE = [
  '# test fixture in CC-CEDICT format',
  '高興 高兴 [gao1 xing4] /happy/glad/',
  '高 高 [gao1] /high/tall/',
  '興 兴 [xing1] /to rise/to flourish/',
  '興 兴 [xing4] /feeling or desire to do sth/',
  '我 我 [wo3] /I; me; my/',
  '很 很 [hen3] /(adverb of degree)/quite/very/',
  '你 你 [ni3] /you/',
  '好 好 [hao3] /good/',
  '王 王 [Wang2] /surname Wang/',
  '明 明 [ming2] /bright/',
  '你好 你好 [ni3 hao3] /hello/hi/',
].join('\n');

const dir = mkdtempSync(join(tmpdir(), 'hanyu-verify-'));
writeFileSync(join(dir, 'cedict.u8'), FIXTURE);
const cedict = loadCedict(join(dir, 'cedict.u8'));
const v = new Verifier(cedict, syllableSet([...cedict.entries.values()].flat().map((e) => e.reading)));

test('words must match a CC-CEDICT reading and sense', () => {
  assert.equal(v.verifyWord({ hanzi: '高兴', reading: 'gao1 xing4', en: ['happy'] }).ok, true);
  assert.equal(v.verifyWord({ hanzi: '高兴', reading: 'gao1 xing1', en: [] }).ok, false);
  assert.equal(v.verifyWord({ hanzi: '高兴', reading: 'gao1 xing4', en: ['sad'] }).ok, false);
  assert.equal(v.verifyWord({ hanzi: '我', reading: 'wo3', en: ['me'] }).ok, true, 'senses split on ";"');
});

test('sentences are aligned syllable by syllable', () => {
  const ok = v.verifyText('我很高兴。', 'Wǒ hěn gāoxìng.');
  assert.equal(ok.ok, true, ok.errors.join());
  assert.deepEqual(ok.tokens.map((t) => t.hanzi), ['我', '很', '高兴']);
  assert.equal(v.verifyText('我很高兴。', 'Wǒ hěn gāo.').ok, false, 'syllable count mismatch');
  assert.equal(v.verifyText('我很高兴。', 'Wǒ hēn gāoxìng.').ok, false, 'wrong tone');
});

test('a known headword cannot be split to borrow another reading', () => {
  const r = v.verifyText('我很高兴。', 'Wǒ hěn gāoxīng.');
  assert.equal(r.ok, false);
});

test('words missing from the dictionary are verified as compounds of known words', () => {
  const r = v.verifyText('王明你好', 'Wángmíng nǐ hǎo');
  assert.equal(r.ok, true, r.errors.join());
  assert.equal(r.tokens[0].level, 'compound');
  assert.equal(v.verifyText('王明', 'Wángmīng').ok, false);
});

test('tokens record offsets so punctuation survives blanks', () => {
  const r = v.verifyText('你好，我很好。', 'Nǐ hǎo, wǒ hěn hǎo.');
  assert.equal(r.ok, true, r.errors.join());
  const t = r.tokens[2];
  assert.equal('你好，我很好。'.slice(t.hanziStart, t.hanziEnd), '我');
  assert.equal('Nǐ hǎo, wǒ hěn hǎo.'.slice(t.pinyinStart, t.pinyinEnd), 'wǒ');
});

test('unverifiable Chinese is detected', () => {
  assert.equal(v.isKnownChinese('我很好'), true);
  assert.equal(v.isKnownChinese('我很猫'), false);
});

test('the authored spelling wins over a capitalised surname entry', () => {
  writeFileSync(join(dir, 'ma.u8'), ['馬 马 [Ma3] /surname Ma/', '馬 马 [ma3] /horse/'].join('\n'));
  const c = loadCedict(join(dir, 'ma.u8'));
  const vv = new Verifier(c, new Set(['ma']));
  assert.equal(vv.verifyWord({ hanzi: '马', reading: 'ma3', en: ['horse'] }).pinyin, 'mǎ');
});
