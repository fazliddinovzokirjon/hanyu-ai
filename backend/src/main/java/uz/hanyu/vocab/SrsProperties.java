package uz.hanyu.vocab;

import java.time.Duration;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Spaced-repetition settings ({@code hanyu.srs.*}). Defaults follow py-fsrs 6 (retention 0.9, learning
 * steps 1 min / 10 min, relearning 10 min); a learning day starts at 04:00 in the learner's time zone.
 */
@ConfigurationProperties("hanyu.srs")
public record SrsProperties(
    @DefaultValue("0.9") double desiredRetention,
    @DefaultValue({"1m", "10m"}) List<Duration> learningSteps,
    @DefaultValue("10m") List<Duration> relearningSteps,
    @DefaultValue("36500") int maximumInterval,
    @DefaultValue("true") boolean fuzz,
    @DefaultValue("4") int dayStartHour,
    @DefaultValue("20m") Duration learnAhead,
    @DefaultValue("7.0") double difficultDifficulty,
    @DefaultValue("2") int difficultLapses,
    @DefaultValue("21") int matureDays) {
}
