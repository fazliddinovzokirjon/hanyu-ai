package uz.hanyu.system;

import java.time.Clock;
import java.time.Instant;
import javax.sql.DataSource;
import org.springframework.boot.info.BuildProperties;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Lightweight health endpoint used by the PWA to show online/offline backend state. */
@RestController
@RequestMapping("/api/v1/system")
public class SystemController {

    public record HealthResponse(String status, boolean database, String version, Instant time) {
    }

    private final DataSource dataSource;
    private final Clock clock;
    private final String version;

    public SystemController(DataSource dataSource, Clock clock, ObjectProvider<BuildProperties> buildProperties) {
        this.dataSource = dataSource;
        this.clock = clock;
        BuildProperties props = buildProperties.getIfAvailable();
        this.version = props != null ? props.getVersion() : "dev";
    }

    @GetMapping("/health")
    public ResponseEntity<HealthResponse> health() {
        boolean dbUp = databaseUp();
        HealthResponse body = new HealthResponse(dbUp ? "UP" : "DEGRADED", dbUp, version, Instant.now(clock));
        return ResponseEntity.status(dbUp ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE).body(body);
    }

    private boolean databaseUp() {
        try (var connection = dataSource.getConnection()) {
            return connection.isValid(2);
        } catch (Exception e) {
            return false;
        }
    }
}
