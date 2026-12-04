package uz.hanyu.pronunciation;

/** Tone-mark placement for a single pinyin syllable (standard rule: a/e first, "ou" marks o, else last vowel). */
final class PinyinMarks {

    private static final String VOWELS = "aeiouü";
    private static final String[] MARKED = {"āáǎà", "ēéěè", "īíǐì", "ōóǒò", "ūúǔù", "ǖǘǚǜ"};

    private PinyinMarks() {
    }

    static String mark(String syllable, int tone) {
        if (tone < 1 || tone > 4) return syllable;
        int at = syllable.indexOf('a');
        if (at < 0) at = syllable.indexOf('e');
        if (at < 0 && syllable.contains("ou")) at = syllable.indexOf('o');
        if (at < 0) {
            for (int i = syllable.length() - 1; i >= 0; i--) {
                if (VOWELS.indexOf(syllable.charAt(i)) >= 0) {
                    at = i;
                    break;
                }
            }
        }
        if (at < 0) return syllable;
        char marked = MARKED[VOWELS.indexOf(syllable.charAt(at))].charAt(tone - 1);
        return syllable.substring(0, at) + marked + syllable.substring(at + 1);
    }
}
