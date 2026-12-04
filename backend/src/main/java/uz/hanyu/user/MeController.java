package uz.hanyu.user;

import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import uz.hanyu.user.MeDtos.MeResponse;

/** The signed-in user's own account. The user id always comes from the token, never from the request. */
@RestController
@RequestMapping("/api/v1/me")
public class MeController {

    private final MeService meService;

    public MeController(MeService meService) {
        this.meService = meService;
    }

    @GetMapping
    public MeResponse me(@AuthenticationPrincipal Jwt jwt) {
        return meService.getMe(userId(jwt));
    }

    @PutMapping("/profile")
    public MeResponse updateProfile(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody MeDtos.UpdateProfileRequest body) {
        return meService.updateProfile(userId(jwt), body);
    }

    @PutMapping("/settings")
    public MeResponse updateSettings(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody MeDtos.UpdateSettingsRequest body) {
        return meService.updateSettings(userId(jwt), body);
    }

    @PutMapping("/daily-goal")
    public MeResponse updateDailyGoal(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody MeDtos.UpdateDailyGoalRequest body) {
        return meService.updateDailyGoal(userId(jwt), body);
    }

    public static UUID userId(Jwt jwt) {
        return UUID.fromString(jwt.getSubject());
    }
}
