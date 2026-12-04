package uz.hanyu.pronunciation;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Everything needed to grade one drill question. Lives only inside a sealed token on the client.
 *
 * @param item     syllable+tone ("ma3") or word ("今天")
 * @param expected the correct option id
 * @param options  option ids in display order (labels are rebuilt on the server)
 */
public record DrillItem(UUID id, UUID userId, String type, String item, String expected, List<String> options,
                        Instant issuedAt) {
}
