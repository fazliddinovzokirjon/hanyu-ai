package uz.hanyu.ratelimit;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import io.github.bucket4j.Bandwidth;
import io.github.bucket4j.Bucket;
import io.github.bucket4j.ConsumptionProbe;
import java.time.Duration;
import org.springframework.stereotype.Component;

/**
 * In-memory token buckets keyed by policy + subject (IP, e-mail, user id).
 * Bounded by Caffeine so a flood of distinct keys cannot exhaust memory.
 * Single-instance only — see docs/SYSTEM_ARCHITECTURE.md for the multi-instance plan.
 */
@Component
public class RateLimiter {

    public record Decision(boolean allowed, long retryAfterSeconds) {
        static final Decision ALLOWED = new Decision(true, 0);
    }

    private final RateLimitProperties props;
    private final Cache<String, Bucket> buckets = Caffeine.newBuilder()
        .maximumSize(100_000)
        .expireAfterAccess(Duration.ofHours(2))
        .build();

    public RateLimiter(RateLimitProperties props) {
        this.props = props;
    }

    public Decision tryConsume(String policy, RateLimitProperties.Limit limit, String subject) {
        if (!props.enabled()) {
            return Decision.ALLOWED;
        }
        Bucket bucket = buckets.get(policy + '|' + subject, k -> newBucket(limit));
        ConsumptionProbe probe = bucket.tryConsumeAndReturnRemaining(1);
        if (probe.isConsumed()) {
            return Decision.ALLOWED;
        }
        long seconds = Math.max(1, (probe.getNanosToWaitForRefill() + 999_999_999L) / 1_000_000_000L);
        return new Decision(false, seconds);
    }

    private static Bucket newBucket(RateLimitProperties.Limit limit) {
        return Bucket.builder()
            .addLimit(Bandwidth.builder().capacity(limit.capacity()).refillGreedy(limit.capacity(), limit.period()).build())
            .build();
    }

    /** Test hook: forget all buckets. */
    public void reset() {
        buckets.invalidateAll();
    }
}
