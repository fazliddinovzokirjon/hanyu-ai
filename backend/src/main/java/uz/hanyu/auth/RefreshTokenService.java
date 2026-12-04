package uz.hanyu.auth;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import uz.hanyu.config.AuthProperties;

/**
 * Opaque, rotating refresh tokens. Only SHA-256 hashes are persisted.
 * <ul>
 *   <li>Every successful refresh revokes the presented token (ROTATED) and issues a successor
 *       in the same family.</li>
 *   <li>Presenting a token that was rotated longer ago than the grace window is treated as
 *       theft: the whole family is revoked.</li>
 *   <li>Within the grace window (two tabs refreshing at once) the caller gets CONFLICT and
 *       simply retries with the newer cookie the browser already holds.</li>
 * </ul>
 */
@Service
public class RefreshTokenService {

    private static final Logger log = LoggerFactory.getLogger(RefreshTokenService.class);
    private static final int TOKEN_BYTES = 32;

    public record Issued(String rawToken, RefreshToken token) {
    }

    public sealed interface Rotation {
        record Success(UUID userId, Issued next) implements Rotation { }
        record Invalid() implements Rotation { }
        record Conflict() implements Rotation { }
        record ReuseDetected(UUID userId) implements Rotation { }
    }

    private final RefreshTokenRepository repository;
    private final AuthProperties props;
    private final Clock clock;
    private final SecureRandom random = new SecureRandom();

    public RefreshTokenService(RefreshTokenRepository repository, AuthProperties props, Clock clock) {
        this.repository = repository;
        this.props = props;
        this.clock = clock;
    }

    @Transactional
    public Issued issue(UUID userId, UUID familyId, String userAgent) {
        byte[] bytes = new byte[TOKEN_BYTES];
        random.nextBytes(bytes);
        String raw = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        Instant now = clock.instant();
        RefreshToken token = new RefreshToken(userId, familyId != null ? familyId : UUID.randomUUID(), hash(raw),
            now, now.plus(props.refreshTokenTtl()), truncate(userAgent));
        repository.save(token);
        return new Issued(raw, token);
    }

    /** Returns a result instead of throwing so that reuse-detection revocations are committed. */
    @Transactional
    public Rotation rotate(String raw, String userAgent) {
        if (raw == null || raw.isBlank() || raw.length() > 128) {
            return new Rotation.Invalid();
        }
        Instant now = clock.instant();
        RefreshToken current = repository.findByHashForUpdate(hash(raw)).orElse(null);
        if (current == null) {
            return new Rotation.Invalid();
        }
        if (current.getRevokedAt() != null) {
            boolean recentlyRotated = current.getRevokedReason() == RefreshToken.RevokeReason.ROTATED
                && Duration.between(current.getRevokedAt(), now).compareTo(props.rotationGrace()) <= 0;
            if (recentlyRotated) {
                return new Rotation.Conflict();
            }
            if (current.getRevokedReason() == RefreshToken.RevokeReason.ROTATED) {
                int n = repository.revokeFamily(current.getFamilyId(), RefreshToken.RevokeReason.REUSE_DETECTED, now);
                log.warn("Refresh token reuse detected for user {} (family {}), revoked {} token(s)",
                    current.getUserId(), current.getFamilyId(), n);
                return new Rotation.ReuseDetected(current.getUserId());
            }
            return new Rotation.Invalid();
        }
        if (!current.isActive(now)) {
            return new Rotation.Invalid();
        }
        Issued next = issue(current.getUserId(), current.getFamilyId(), userAgent);
        current.revoke(RefreshToken.RevokeReason.ROTATED, now);
        current.replacedBy(next.token().getId());
        return new Rotation.Success(current.getUserId(), next);
    }

    /** Revokes the given token if it exists and is active. Idempotent. */
    @Transactional
    public void revoke(String raw, RefreshToken.RevokeReason reason) {
        if (raw == null || raw.isBlank() || raw.length() > 128) {
            return;
        }
        repository.findByTokenHash(hash(raw))
            .filter(t -> t.getRevokedAt() == null)
            .ifPresent(t -> t.revoke(reason, clock.instant()));
    }

    @Transactional
    public int revokeAll(UUID userId, RefreshToken.RevokeReason reason) {
        return repository.revokeAllForUser(userId, reason, clock.instant());
    }

    /** Daily housekeeping: drop tokens that expired more than a week ago. */
    @Scheduled(cron = "${hanyu.auth.cleanup-cron:0 17 3 * * *}")
    @Transactional
    public void deleteExpired() {
        int n = repository.deleteExpiredBefore(clock.instant().minus(Duration.ofDays(7)));
        if (n > 0) {
            log.info("Deleted {} expired refresh token(s)", n);
        }
    }

    static String hash(String raw) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(raw.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String truncate(String s) {
        if (s == null) {
            return null;
        }
        return s.length() <= 255 ? s : s.substring(0, 255);
    }
}
