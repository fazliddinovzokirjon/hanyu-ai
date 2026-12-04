package uz.hanyu.vocab;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import uz.hanyu.user.MeController;
import uz.hanyu.vocab.VocabDtos.DifficultRequest;
import uz.hanyu.vocab.VocabDtos.FinishSessionRequest;
import uz.hanyu.vocab.VocabDtos.Queue;
import uz.hanyu.vocab.VocabDtos.ReviewRequest;
import uz.hanyu.vocab.VocabDtos.ReviewResult;
import uz.hanyu.vocab.VocabDtos.SessionDto;
import uz.hanyu.vocab.VocabDtos.StartSessionRequest;
import uz.hanyu.vocab.VocabDtos.Streak;
import uz.hanyu.vocab.VocabDtos.VocabStats;
import uz.hanyu.vocab.VocabDtos.WordProgress;

/** Personal spaced repetition. The user is always the access token's subject. */
@Validated
@RestController
@RequestMapping("/api/v1/srs")
public class SrsController {

    private final ReviewService reviews;
    private final VocabStatsService stats;

    public SrsController(ReviewService reviews, VocabStatsService stats) {
        this.reviews = reviews;
        this.stats = stats;
    }

    @GetMapping("/queue")
    public ResponseEntity<Queue> queue(@AuthenticationPrincipal Jwt jwt,
                                       @RequestParam(defaultValue = "DAILY") @Pattern(regexp = "DAILY|DIFFICULT") String mode,
                                       @RequestParam(defaultValue = "100") @Min(1) @Max(200) int limit) {
        return noStore(reviews.queue(MeController.userId(jwt), mode, limit));
    }

    @GetMapping("/cards")
    public ResponseEntity<Queue> cards(@AuthenticationPrincipal Jwt jwt,
                                       @RequestParam @Size(min = 1, max = 50) List<UUID> ids) {
        return noStore(reviews.cards(MeController.userId(jwt), ids));
    }

    @GetMapping("/progress")
    public ResponseEntity<List<WordProgress>> progress(@AuthenticationPrincipal Jwt jwt) {
        return noStore(reviews.progress(MeController.userId(jwt)));
    }

    @PostMapping("/sessions")
    public ResponseEntity<SessionDto> start(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody StartSessionRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED).cacheControl(CacheControl.noStore())
            .body(reviews.startSession(MeController.userId(jwt), req.mode()));
    }

    @GetMapping("/sessions/{id}")
    public ResponseEntity<SessionDto> session(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        return noStore(reviews.session(MeController.userId(jwt), id));
    }

    @PostMapping("/sessions/{id}/finish")
    public ResponseEntity<SessionDto> finish(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
                                             @Valid @RequestBody FinishSessionRequest req) {
        return noStore(reviews.finishSession(MeController.userId(jwt), id, req.activeSeconds()));
    }

    /** Idempotent by clientReviewId: a retry returns the stored result with replayed=true. */
    @PostMapping("/reviews")
    public ResponseEntity<ReviewResult> review(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody ReviewRequest req) {
        return noStore(reviews.review(MeController.userId(jwt), req));
    }

    @PutMapping("/words/{id}/difficult")
    public ResponseEntity<WordProgress> flag(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
                                             @Valid @RequestBody DifficultRequest req) {
        return noStore(reviews.setFlag(MeController.userId(jwt), id, req.flagged()));
    }

    @GetMapping("/stats")
    public ResponseEntity<VocabStats> stats(@AuthenticationPrincipal Jwt jwt) {
        return noStore(stats.stats(MeController.userId(jwt)));
    }

    @GetMapping("/streak")
    public ResponseEntity<Streak> streak(@AuthenticationPrincipal Jwt jwt) {
        return noStore(stats.streak(MeController.userId(jwt)));
    }

    private static <T> ResponseEntity<T> noStore(T body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }
}
