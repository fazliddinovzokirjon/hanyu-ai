package uz.hanyu.vocab;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import uz.hanyu.vocab.VocabDtos.CategoryDto;
import uz.hanyu.vocab.VocabDtos.DictionaryWord;
import uz.hanyu.vocab.VocabDtos.SearchResult;

/** Public dictionary of the verified vocabulary. Cacheable; /all is what the app stores for offline use. */
@Validated
@RestController
@RequestMapping("/api/v1/vocabulary")
public class VocabularyController {

    private static final CacheControl CACHE = CacheControl.maxAge(Duration.ofMinutes(5)).cachePublic();
    private final VocabularyService vocabulary;

    public VocabularyController(VocabularyService vocabulary) {
        this.vocabulary = vocabulary;
    }

    @GetMapping
    public ResponseEntity<SearchResult> search(
            @RequestParam(required = false) @Size(max = 60) String q,
            @RequestParam(required = false) @Pattern(regexp = "^[A-Z_]{1,32}$") String category,
            @RequestParam(required = false) @Min(1) @Max(7) Integer hsk,
            @RequestParam(defaultValue = "0") @Min(0) int offset,
            @RequestParam(defaultValue = "50") @Min(1) @Max(200) int limit) {
        return ResponseEntity.ok().cacheControl(CACHE).body(vocabulary.search(q, category, hsk, offset, limit));
    }

    @GetMapping("/all")
    public ResponseEntity<List<DictionaryWord>> all() {
        return ResponseEntity.ok().cacheControl(CACHE).body(vocabulary.all());
    }

    @GetMapping("/categories")
    public ResponseEntity<List<CategoryDto>> categories() {
        return ResponseEntity.ok().cacheControl(CACHE).body(vocabulary.categories());
    }

    @GetMapping("/{id}")
    public ResponseEntity<DictionaryWord> get(@PathVariable UUID id) {
        return ResponseEntity.ok().cacheControl(CACHE).body(vocabulary.get(id));
    }
}
