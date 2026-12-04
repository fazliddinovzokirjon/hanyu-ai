package uz.hanyu.common.validation;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Password policy: 8+ characters, at most 72 UTF-8 bytes (BCrypt input limit),
 * at least one letter and one digit, not only whitespace.
 */
@Target({ElementType.FIELD, ElementType.PARAMETER, ElementType.RECORD_COMPONENT})
@Retention(RetentionPolicy.RUNTIME)
@Constraint(validatedBy = PasswordPolicyValidator.class)
public @interface ValidPassword {
    String message() default "Password does not meet the policy";
    Class<?>[] groups() default {};
    Class<? extends Payload>[] payload() default {};
}
