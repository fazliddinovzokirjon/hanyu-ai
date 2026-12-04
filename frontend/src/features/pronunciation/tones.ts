const VOWELS = 'aeiouü';
const MARKED = ['āáǎà', 'ēéěè', 'īíǐì', 'ōóǒò', 'ūúǔù', 'ǖǘǚǜ'];

/** Standard tone-mark placement (a/e first, "ou" marks o, else the last vowel). Same rule as the server. */
export function markTone(syllable: string, tone: number): string {
  if (tone < 1 || tone > 4) return syllable;
  let at = syllable.indexOf('a');
  if (at < 0) at = syllable.indexOf('e');
  if (at < 0 && syllable.includes('ou')) at = syllable.indexOf('o');
  if (at < 0) {
    for (let i = syllable.length - 1; i >= 0; i--) {
      if (VOWELS.includes(syllable[i]!)) {
        at = i;
        break;
      }
    }
  }
  if (at < 0) return syllable;
  const marked = MARKED[VOWELS.indexOf(syllable[at]!)]![tone - 1]!;
  return syllable.slice(0, at) + marked + syllable.slice(at + 1);
}
