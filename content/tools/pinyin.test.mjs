// Run: node --test content/tools
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { numericToMarked, parseMarkedSyllable, splitWord, tonesOf, canonicalNumeric } from './lib/pinyin.mjs';

const VALID = new Set(['ni', 'hao', 'xie', 'zhong', 'guo', 'ren', 'xi', 'an', 'lü', 'nü', 'er', 'shi', 'liu', 'gui', 'ma', 'e', 'ai', 'ou', 'wu', 'zi', 'bie', 'ke', 'si', 'tan']);

test('numeric → tone marks follows the a/e/ou/last-vowel rule', () => {
  assert.equal(numericToMarked('ni3 hao3'), 'nǐ hǎo');
  assert.equal(numericToMarked('xie4 xie5'), 'xiè xie');
  assert.equal(numericToMarked('liu4'), 'liù');
  assert.equal(numericToMarked('gui4'), 'guì');
  assert.equal(numericToMarked('lu:3'), 'lǚ');
  assert.equal(numericToMarked('ou1'), 'ōu');
  assert.equal(numericToMarked('Wu1 zi1 bie2 ke4 si1 tan3'), 'Wū zī bié kè sī tǎn');
});

test('marked syllables parse to base + tone, unmarked is neutral', () => {
  assert.deepEqual(parseMarkedSyllable('xiè'), { base: 'xie', tone: 4 });
  assert.deepEqual(parseMarkedSyllable('ma'), { base: 'ma', tone: 5 });
  assert.deepEqual(parseMarkedSyllable('nǚ'), { base: 'nü', tone: 3 });
  assert.throws(() => parseMarkedSyllable('nǐhǎo'));
});

test('pinyin words split into syllables, apostrophes separate', () => {
  assert.deepEqual(splitWord('Zhōngguórén', VALID), ['zhong1', 'guo2', 'ren2']);
  assert.deepEqual(splitWord('xièxie', VALID), ['xie4', 'xie5']);
  assert.deepEqual(splitWord("Xī'ān", VALID), ['xi1', 'an1']);
  assert.deepEqual(splitWord('Wūzībiékèsītǎn', VALID), ['wu1', 'zi1', 'bie2', 'ke4', 'si1', 'tan3']);
  assert.equal(splitWord('qqq', VALID), null);
});

test('helpers', () => {
  assert.deepEqual(tonesOf('xie4 xie5'), [4, 5]);
  assert.equal(canonicalNumeric(' Nu:3  ren2 '), 'nü3 ren2');
});
