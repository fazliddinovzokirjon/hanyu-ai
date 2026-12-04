package uz.hanyu;

import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import uz.hanyu.support.IntegrationTest;

/** The database itself enforces the invariants, even if application validation is bypassed. */
@IntegrationTest
class IdentitySchemaIntegrationTest {

    @Autowired JdbcTemplate jdbc;

    private String insertUser(String email) {
        return jdbc.queryForObject("insert into users (email, password_hash) values (?, 'x') returning id::text",
            String.class, email);
    }

    @Test
    void emailMustBeStoredNormalizedAndUnique() {
        assertThatThrownBy(() -> insertUser("Upper@Example.uz")).isInstanceOf(DataIntegrityViolationException.class);
        insertUser("schema-unique@example.uz");
        assertThatThrownBy(() -> insertUser("schema-unique@example.uz")).isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void settingsAndGoalConstraintsHold() {
        String id = insertUser("schema-" + System.nanoTime() + "@example.uz");
        assertThatThrownBy(() -> jdbc.update(
            "insert into user_settings (user_id, reminders_enabled, reminder_days) values (?::uuid, true, 0)", id))
            .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.update(
            "insert into user_settings (user_id, audio_speed) values (?::uuid, 2.0)", id))
            .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.update(
            "insert into daily_goals (user_id, vocabulary_minutes, pronunciation_minutes, listening_minutes, "
                + "speaking_minutes, conversation_minutes) values (?::uuid, 0, 0, 0, 0, 0)", id))
            .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.update(
            "insert into user_profiles (user_id, display_name, interface_language) values (?::uuid, 'A', 'xx')", id))
            .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void deletingAUserCascadesToOwnedRows() {
        String id = insertUser("schema-cascade-" + System.nanoTime() + "@example.uz");
        jdbc.update("insert into user_profiles (user_id, display_name) values (?::uuid, 'A')", id);
        jdbc.update("insert into user_settings (user_id) values (?::uuid)", id);
        jdbc.update("insert into daily_goals (user_id) values (?::uuid)", id);
        jdbc.update("insert into refresh_tokens (user_id, family_id, token_hash, expires_at) "
            + "values (?::uuid, gen_random_uuid(), md5(random()::text) || md5(random()::text), now())", id);
        jdbc.update("delete from users where id = ?::uuid", id);
        Integer remaining = jdbc.queryForObject("""
            select (select count(*) from user_profiles where user_id = ?::uuid)
                 + (select count(*) from user_settings where user_id = ?::uuid)
                 + (select count(*) from daily_goals where user_id = ?::uuid)
                 + (select count(*) from refresh_tokens where user_id = ?::uuid)""", Integer.class, id, id, id, id);
        org.assertj.core.api.Assertions.assertThat(remaining).isZero();
    }
}
