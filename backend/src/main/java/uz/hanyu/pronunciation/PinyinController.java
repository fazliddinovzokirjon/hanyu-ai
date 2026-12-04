package uz.hanyu.pronunciation;

import java.time.Duration;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import uz.hanyu.pronunciation.PronunciationDtos.Chart;
import uz.hanyu.pronunciation.PronunciationDtos.TonePairs;

/** Public reference data: the pinyin chart and the tone-pair word bank. */
@RestController
@RequestMapping("/api/v1/pinyin")
public class PinyinController {

    private static final CacheControl CACHE = CacheControl.maxAge(Duration.ofMinutes(5)).cachePublic();

    private final PinyinChartService chart;

    public PinyinController(PinyinChartService chart) {
        this.chart = chart;
    }

    @GetMapping("/chart")
    public ResponseEntity<Chart> chart() {
        return ResponseEntity.ok().cacheControl(CACHE).body(chart.chart());
    }

    @GetMapping("/tone-pairs")
    public ResponseEntity<TonePairs> tonePairs() {
        return ResponseEntity.ok().cacheControl(CACHE).body(chart.tonePairs());
    }
}
