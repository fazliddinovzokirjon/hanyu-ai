package uz.hanyu.common;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.slf4j.MDC;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;

class ApiProblemTest {

    @AfterEach
    void clear() {
        MDC.clear();
    }

    @Test
    void includesCodeAndRequestIdFromMdc() {
        MDC.put(RequestIdFilter.MDC_KEY, "abc12345");
        ProblemDetail p = ApiProblem.of(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "x");
        assertThat(p.getStatus()).isEqualTo(404);
        assertThat(p.getProperties()).containsEntry("code", "NOT_FOUND").containsEntry("requestId", "abc12345");
    }

    @Test
    void omitsRequestIdWhenAbsentAndCarriesFieldErrors() {
        ProblemDetail p = ApiProblem.withErrors(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, "bad",
            List.of(new ApiProblem.FieldError("email", "Email")));
        assertThat(p.getProperties()).doesNotContainKey("requestId");
        assertThat(p.getProperties().get("errors")).asList().hasSize(1);
    }
}
