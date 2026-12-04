package uz.hanyu.learning;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Pattern;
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
import uz.hanyu.learning.LearningDtos.AnswerRequest;
import uz.hanyu.learning.LearningDtos.AnswerResult;
import uz.hanyu.learning.LearningDtos.AttemptResult;
import uz.hanyu.learning.LearningDtos.AttemptState;
import uz.hanyu.learning.LearningDtos.CompleteRequest;
import uz.hanyu.learning.LearningDtos.CourseProgress;
import uz.hanyu.learning.LearningDtos.PositionRequest;
import uz.hanyu.learning.LearningDtos.ProgressSummary;
import uz.hanyu.user.MeController;

/** Authenticated learning endpoints. The user is always taken from the access token. */
@Validated
@RestController
@RequestMapping("/api/v1")
public class LearningController {

    private final LessonAttemptService attempts;
    private final ProgressService progress;

    public LearningController(LessonAttemptService attempts, ProgressService progress) {
        this.attempts = attempts;
        this.progress = progress;
    }

    /** Starts a new attempt, or resumes the open one (200 instead of 201). 409 LESSON_LOCKED if prerequisites are missing. */
    @PostMapping("/lessons/{code}/attempts")
    public ResponseEntity<AttemptState> start(@AuthenticationPrincipal Jwt jwt,
                                              @PathVariable @Pattern(regexp = CourseController.CODE) String code) {
        AttemptState state = attempts.start(MeController.userId(jwt), code);
        return ResponseEntity.status(state.resumed() ? HttpStatus.OK : HttpStatus.CREATED)
            .cacheControl(CacheControl.noStore()).body(state);
    }

    @GetMapping("/lesson-attempts/{id}")
    public ResponseEntity<AttemptState> get(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        return noStore(attempts.get(MeController.userId(jwt), id));
    }

    @PutMapping("/lesson-attempts/{id}/position")
    public ResponseEntity<Void> position(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
                                         @Valid @RequestBody PositionRequest req) {
        attempts.savePosition(MeController.userId(jwt), id, req.step(), req.activeSeconds());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/lesson-attempts/{id}/answers")
    public ResponseEntity<AnswerResult> answer(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
                                               @Valid @RequestBody AnswerRequest req) {
        return noStore(attempts.answer(MeController.userId(jwt), id, req.exerciseId(), req.answer()));
    }

    @PostMapping("/lesson-attempts/{id}/complete")
    public ResponseEntity<AttemptResult> complete(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
                                                  @Valid @RequestBody CompleteRequest req) {
        return noStore(attempts.complete(MeController.userId(jwt), id, req.activeSeconds()));
    }

    @GetMapping("/lesson-attempts/{id}/result")
    public ResponseEntity<AttemptResult> result(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        return noStore(attempts.result(MeController.userId(jwt), id));
    }

    @GetMapping("/progress/courses/{code}")
    public ResponseEntity<CourseProgress> courseProgress(@AuthenticationPrincipal Jwt jwt,
                                                         @PathVariable @Pattern(regexp = CourseController.CODE) String code) {
        return noStore(progress.courseProgress(MeController.userId(jwt), code));
    }

    @GetMapping("/progress/summary")
    public ResponseEntity<ProgressSummary> summary(@AuthenticationPrincipal Jwt jwt,
                                                   @RequestParam(defaultValue = ProgressService.DEFAULT_COURSE)
                                                   @Pattern(regexp = CourseController.CODE) String course) {
        return noStore(progress.summary(MeController.userId(jwt), course));
    }

    private static <T> ResponseEntity<T> noStore(T body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }
}
