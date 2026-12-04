package uz.hanyu.pronunciation;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.ByteBuffer;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import javax.crypto.Cipher;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.stereotype.Component;

/**
 * Seals a drill item (including its answer) into an opaque, tamper-proof token with AES-256-GCM.
 * The client only ever sees the token plus the prompt; the server reads the answer back when grading.
 * The key is derived from the JWT signing key, so no extra secret has to be configured.
 */
@Component
public class ItemSealer {

    private static final int IV_BYTES = 12;
    private static final int TAG_BITS = 128;

    private final SecretKey key;
    private final ObjectMapper json;
    private final SecureRandom random = new SecureRandom();

    public ItemSealer(SecretKey jwtSigningKey, ObjectMapper json) throws GeneralSecurityException {
        MessageDigest sha = MessageDigest.getInstance("SHA-256");
        sha.update("hanyu-ai/tone-drill-items/v1".getBytes(java.nio.charset.StandardCharsets.UTF_8));
        sha.update(jwtSigningKey.getEncoded());
        this.key = new SecretKeySpec(sha.digest(), "AES");
        this.json = json;
    }

    public String seal(DrillItem item) {
        try {
            byte[] iv = new byte[IV_BYTES];
            random.nextBytes(iv);
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, iv));
            byte[] body = c.doFinal(json.writeValueAsBytes(item));
            return Base64.getUrlEncoder().withoutPadding()
                .encodeToString(ByteBuffer.allocate(iv.length + body.length).put(iv).put(body).array());
        } catch (Exception e) {
            throw new IllegalStateException("Cannot seal drill item", e);
        }
    }

    /** Returns null for anything that was not produced by {@link #seal} with this key (tampered, foreign, garbage). */
    public DrillItem open(String token) {
        try {
            byte[] raw = Base64.getUrlDecoder().decode(token);
            if (raw.length <= IV_BYTES + 16) return null;
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, raw, 0, IV_BYTES));
            return json.readValue(c.doFinal(raw, IV_BYTES, raw.length - IV_BYTES), DrillItem.class);
        } catch (Exception e) {
            return null;
        }
    }
}
