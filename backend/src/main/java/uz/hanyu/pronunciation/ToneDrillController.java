package uz.hanyu.pronunciation;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import uz.hanyu.pronunciation.PronunciationDtos.AnswerRequest;
import uz.hanyu.pronunciation.PronunciationDtos.AnswerResult;
import uz.hanyu.pronunciation.PronunciationDtos.DrillSet;
import uz.hanyu.pronunciation.PronunciationDtos.ToneStats;
import uz.hanyu.user.MeController;

/** Personal tone trainer. The user is always the access token's subject. */
@Validated
@RestController
@RequestMapping("/api/v1/tones")
public class ToneDrillController {

    private final ToneDrillService drills;

    public ToneDrillController(ToneDrillService drills) {
        this.drills = drills;
    }

    @GetMapping("/drill")
    public ResponseEntity<DrillSet> drill(@AuthenticationPrincipal Jwt jwt, @RequestParam String type,
                                          @RequestParam(defaultValue = "10") @Min(1) @Max(20) int count) {
        return noStore(drills.drill(MeController.userId(jwt), ToneDrillService.parseType(type), count));
    }

    @PostMapping("/answers")
    public ResponseEntity<AnswerResult> answer(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody AnswerRequest req) {
        return noStore(drills.answer(MeController.userId(jwt), req));
    }

    @GetMapping("/stats")
    public ResponseEntity<ToneStats> stats(@AuthenticationPrincipal Jwt jwt) {
        return noStore(drills.stats(MeController.userId(jwt)));
    }

    private static <T> ResponseEntity<T> noStore(T body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }
}
