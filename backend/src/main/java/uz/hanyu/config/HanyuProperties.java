package uz.hanyu.config;

import jakarta.validation.constraints.NotEmpty;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/**
 * Application-specific configuration bound from {@code hanyu.*}.
 */
@Validated
@ConfigurationProperties(prefix = "hanyu")
public record HanyuProperties(Cors cors) {

    public HanyuProperties {
        if (cors == null) {
            cors = new Cors(List.of("http://localhost:5173"));
        }
    }

    /** Allowed browser origins for cross-origin API calls (dev only; prod is same-origin). */
    public record Cors(@NotEmpty List<String> allowedOrigins) {
    }
}
