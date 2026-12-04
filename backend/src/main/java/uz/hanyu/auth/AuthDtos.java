package uz.hanyu.auth;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import uz.hanyu.common.validation.ValidPassword;
import uz.hanyu.common.validation.ValidTimezone;
import uz.hanyu.user.LearningGoal;
import uz.hanyu.user.MeDtos.MeResponse;

public final class AuthDtos {

    private AuthDtos() {
    }

    public record RegisterRequest(
        @NotBlank @Email @Size(max = 254) String email,
        @ValidPassword String password,
        @NotBlank @Size(max = 60) String displayName,
        @ValidTimezone String timezone,
        LearningGoal learningGoal) {

        public RegisterRequest {
            email = email == null ? null : email.trim();
            displayName = displayName == null ? null : displayName.trim();
        }

        @Override
        public String toString() {
            return "RegisterRequest[email=" + email + ", password=***]";
        }
    }

    public record LoginRequest(
        @NotBlank @Size(max = 254) String email,
        @NotBlank @Size(max = 200) String password) {

        public LoginRequest {
            email = email == null ? null : email.trim();
        }

        @Override
        public String toString() {
            return "LoginRequest[email=" + email + ", password=***]";
        }
    }

    public record ChangePasswordRequest(
        @NotBlank @Size(max = 200) String currentPassword,
        @ValidPassword String newPassword) {

        @Override
        public String toString() {
            return "ChangePasswordRequest[***]";
        }
    }

    /** The refresh token is deliberately absent: it travels only in the HttpOnly cookie. */
    public record AuthResponse(String accessToken, String tokenType, long expiresIn, MeResponse user) {
    }
}
