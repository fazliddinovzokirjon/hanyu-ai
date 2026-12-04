package uz.hanyu.pronunciation;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Set;
import org.junit.jupiter.api.Test;

class PinyinMarksTest {

    @Test
    void placesTheMarkOnTheStandardVowel() {
        assertThat(PinyinMarks.mark("ma", 1)).isEqualTo("mā");
        assertThat(PinyinMarks.mark("hao", 3)).isEqualTo("hǎo");
        assertThat(PinyinMarks.mark("xie", 4)).isEqualTo("xiè");
        assertThat(PinyinMarks.mark("dou", 1)).isEqualTo("dōu");
        assertThat(PinyinMarks.mark("liu", 2)).isEqualTo("liú");
        assertThat(PinyinMarks.mark("gui", 4)).isEqualTo("guì");
        assertThat(PinyinMarks.mark("lü", 3)).isEqualTo("lǚ");
        assertThat(PinyinMarks.mark("nüe", 4)).isEqualTo("nüè");
        assertThat(PinyinMarks.mark("er", 2)).isEqualTo("ér");
        assertThat(PinyinMarks.mark("ma", 5)).isEqualTo("ma");
    }

    @Test
    void confusablesStayInsideTheSyllableInventory() {
        Set<String> inventory = Set.of("zhi", "zi", "ji", "shan", "shang", "san", "lü", "lu", "nü", "ju", "qu", "zhu");
        assertThat(ToneDrillService.confusables("zhi", inventory)).containsExactlyInAnyOrder("zi", "ji");
        assertThat(ToneDrillService.confusables("shan", inventory)).containsExactlyInAnyOrder("san", "shang");
        assertThat(ToneDrillService.confusables("lü", inventory)).containsExactlyInAnyOrder("lu", "nü");
        // ju is jü: its confusable zh+ü does not exist, and plain "u" after j is impossible
        assertThat(ToneDrillService.confusables("ju", inventory)).containsExactlyInAnyOrder("qu");
    }

    @Test
    void weightFavoursUnseenAndWeakItems() {
        double unseen = ToneDrillService.weight(null);
        double strong = ToneDrillService.weight(new int[] {40, 40});
        double weak = ToneDrillService.weight(new int[] {40, 10});
        assertThat(weak).isGreaterThan(unseen).isGreaterThan(strong);
    }
}
