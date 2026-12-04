package uz.hanyu.learning;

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
import uz.hanyu.learning.LearningDtos.CourseDetail;
import uz.hanyu.learning.LearningDtos.CourseSummary;
import uz.hanyu.learning.LearningDtos.LessonDetail;

/**
 * Public course content. Lesson content is readable without an account (and cacheable, which is
 * what makes previously opened lessons available offline); exercise solutions are never included.
 */
@Validated
@RestController
@RequestMapping("/api/v1")
public class CourseController {

    static final String CODE = "^[a-z0-9-]{1,64}$";
    private static final CacheControl CACHE = CacheControl.maxAge(Duration.ofMinutes(5)).cachePublic();

    private final CourseQueryService courses;

    public CourseController(CourseQueryService courses) {
        this.courses = courses;
    }

    @GetMapping("/courses")
    public ResponseEntity<List<CourseSummary>> list() {
        return ResponseEntity.ok().cacheControl(CACHE).body(courses.listCourses());
    }

    @GetMapping("/courses/{code}")
    public ResponseEntity<CourseDetail> course(@PathVariable @Pattern(regexp = CODE) String code) {
        return ResponseEntity.ok().cacheControl(CACHE).body(courses.getCourse(code));
    }

    @GetMapping("/lessons/{code}")
    public ResponseEntity<LessonDetail> lesson(@PathVariable @Pattern(regexp = CODE) String code) {
        return ResponseEntity.ok().cacheControl(CACHE).body(courses.getLesson(code));
    }
}
