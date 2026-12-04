package uz.hanyu.support;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.ActiveProfiles;

/**
 * Full-context integration test against a real PostgreSQL database
 * (default {@code jdbc:postgresql://localhost:5432/hanyu_test}, override with TEST_DB_URL).
 * The schema is cleaned and re-migrated once per Spring context.
 */
@Target(ElementType.TYPE)
@Retention(RetentionPolicy.RUNTIME)
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(CleanMigrateConfig.class)
public @interface IntegrationTest {
}
