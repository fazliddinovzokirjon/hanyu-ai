package uz.hanyu.ratelimit;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Token-bucket limits bound from {@code hanyu.rate-limit.*}. Each limit allows {@code capacity}
 * requests per {@code period}, refilled greedily. Defaults live in application.yml.
 */
@ConfigurationProperties(prefix = "hanyu.rate-limit")
public record RateLimitProperties(
    @DefaultValue("true") boolean enabled,
    Limit loginPerIp,
    Limit loginPerEmail,
    Limit registerPerIp,
    Limit refreshPerIp,
    Limit apiPerUser,
    Limit apiPerIp) {

    public record Limit(int capacity, Duration period) {
        public Limit {
            if (capacity < 1) {
                throw new IllegalArgumentException("capacity must be >= 1");
            }
            if (period == null || period.isNegative() || period.isZero()) {
                throw new IllegalArgumentException("period must be positive");
            }
        }
    }
}
