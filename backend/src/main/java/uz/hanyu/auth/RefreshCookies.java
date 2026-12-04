package uz.hanyu.auth;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Duration;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;
import org.springframework.web.util.WebUtils;
import uz.hanyu.config.AuthProperties;

/** Builds the HttpOnly refresh-token cookie; the token is never readable by JavaScript. */
@Component
public class RefreshCookies {

    private final AuthProperties props;

    public RefreshCookies(AuthProperties props) {
        this.props = props;
    }

    public ResponseCookie create(String rawToken) {
        return base(rawToken).maxAge(props.refreshTokenTtl()).build();
    }

    public ResponseCookie clear() {
        return base("").maxAge(Duration.ZERO).build();
    }

    public String read(HttpServletRequest request) {
        Cookie cookie = WebUtils.getCookie(request, props.cookie().name());
        return cookie == null ? null : cookie.getValue();
    }

    private ResponseCookie.ResponseCookieBuilder base(String value) {
        AuthProperties.Cookie c = props.cookie();
        return ResponseCookie.from(c.name(), value)
            .httpOnly(true)
            .secure(c.secure())
            .sameSite(c.sameSite())
            .path(c.path());
    }
}
