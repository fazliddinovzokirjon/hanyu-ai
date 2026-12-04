package uz.hanyu.content;

import jakarta.validation.constraints.Pattern;
import java.time.Duration;
import java.util.List;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Public learning roadmap. */
@Validated
@RestController
@RequestMapping("/api/v1/stages")
public class StageController {

    private static final CacheControl CACHE = CacheControl.maxAge(Duration.ofMinutes(10)).cachePublic();

    private final StageService stageService;

    public StageController(StageService stageService) {
        this.stageService = stageService;
    }

    @GetMapping
    public ResponseEntity<List<StageDto>> list() {
        return ResponseEntity.ok().cacheControl(CACHE).body(stageService.listStages());
    }

    @GetMapping("/{code}")
    public ResponseEntity<StageDto> get(@PathVariable @Pattern(regexp = "^[a-z0-9-]{1,64}$") String code) {
        return ResponseEntity.ok().cacheControl(CACHE).body(stageService.getStage(code));
    }
}
