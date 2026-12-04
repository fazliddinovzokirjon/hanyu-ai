package uz.hanyu.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import uz.hanyu.common.ApiException;
import uz.hanyu.common.ApiProblem;
import uz.hanyu.common.ErrorCode;
import uz.hanyu.auth.AuthDtos.AuthResponse;
import uz.hanyu.user.MeController;
import uz.hanyu.user.MeService;

@RestController
public class AuthController {

    private final AuthService authService;
    private final MeService meService;
    private final RefreshCookies cookies;

    public AuthController(AuthService authService, MeService meService, RefreshCookies cookies) {
        this.authService = authService;
        this.meService = meService;
        this.cookies = cookies;
    }

    @PostMapping("/api/v1/auth/register")
    public ResponseEntity<AuthResponse> register(@Valid @RequestBody AuthDtos.RegisterRequest body, HttpServletRequest request) {
        return respond(HttpStatus.CREATED, authService.register(body, userAgent(request)));
    }

    @PostMapping("/api/v1/auth/login")
    public ResponseEntity<AuthResponse> login(@Valid @RequestBody AuthDtos.LoginRequest body, HttpServletRequest request) {
        return respond(HttpStatus.OK, authService.login(body, userAgent(request)));
    }

    @PostMapping("/api/v1/auth/refresh")
    public ResponseEntity<?> refresh(HttpServletRequest request) {
        String raw = cookies.read(request);
        if (raw == null || raw.isEmpty()) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.INVALID_REFRESH_TOKEN, "No refresh token");
        }
        try {
            return respond(HttpStatus.OK, authService.refresh(raw, userAgent(request)));
        } catch (ApiException e) {
            if (e.getCode() == ErrorCode.INVALID_REFRESH_TOKEN) {
                // Drop the dead cookie so the browser stops presenting it.
                return ResponseEntity.status(e.getStatus())
                    .header(HttpHeaders.SET_COOKIE, cookies.clear().toString())
                    .contentType(MediaType.APPLICATION_PROBLEM_JSON)
                    .body(ApiProblem.of(e.getStatus(), e.getCode(), e.getMessage()));
            }
            throw e;
        }
    }

    /** Public and idempotent: revokes this device's refresh token (if any) and clears the cookie. */
    @PostMapping("/api/v1/auth/logout")
    public ResponseEntity<Void> logout(HttpServletRequest request) {
        authService.logout(cookies.read(request));
        return ResponseEntity.noContent().header(HttpHeaders.SET_COOKIE, cookies.clear().toString()).build();
    }

    @PostMapping("/api/v1/auth/logout-all")
    public ResponseEntity<Void> logoutAll(@AuthenticationPrincipal Jwt jwt) {
        authService.logoutAll(MeController.userId(jwt));
        return ResponseEntity.noContent().header(HttpHeaders.SET_COOKIE, cookies.clear().toString()).build();
    }

    @PutMapping("/api/v1/me/password")
    public ResponseEntity<AuthResponse> changePassword(@AuthenticationPrincipal Jwt jwt,
                                                       @Valid @RequestBody AuthDtos.ChangePasswordRequest body,
                                                       HttpServletRequest request) {
        return respond(HttpStatus.OK, authService.changePassword(MeController.userId(jwt), body, userAgent(request)));
    }

    private ResponseEntity<AuthResponse> respond(HttpStatus status, AuthService.Session session) {
        UUID userId = session.userId();
        AuthResponse body = new AuthResponse(session.accessToken().value(), "Bearer",
            session.accessToken().expiresInSeconds(), meService.getMe(userId));
        return ResponseEntity.status(status)
            .header(HttpHeaders.SET_COOKIE, cookies.create(session.refreshToken()).toString())
            .header(HttpHeaders.CACHE_CONTROL, "no-store")
            .body(body);
    }

    private static String userAgent(HttpServletRequest request) {
        return request.getHeader(HttpHeaders.USER_AGENT);
    }
}
