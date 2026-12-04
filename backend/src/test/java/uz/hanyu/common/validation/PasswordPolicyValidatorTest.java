package uz.hanyu.common.validation;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class PasswordPolicyValidatorTest {

    @ParameterizedTest
    @ValueSource(strings = {"Parol2024", "xitoy tili 1", "汉语学习abc1", "a1234567", "Salom2025!"})
    void accepts(String password) {
        assertThat(PasswordPolicyValidator.isAcceptable(password)).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "        ", "short1", "onlyletters", "12345678901"})
    void rejects(String password) {
        assertThat(PasswordPolicyValidator.isAcceptable(password)).isFalse();
    }

    @org.junit.jupiter.api.Test
    void rejectsNullAndOver72Bytes() {
        assertThat(PasswordPolicyValidator.isAcceptable(null)).isFalse();
        // 25 CJK characters = 75 UTF-8 bytes, beyond BCrypt's 72-byte input limit.
        assertThat(PasswordPolicyValidator.isAcceptable("汉".repeat(25) + "1")).isFalse();
        assertThat(PasswordPolicyValidator.isAcceptable("a1" + "x".repeat(70))).isTrue();
        assertThat(PasswordPolicyValidator.isAcceptable("a1" + "x".repeat(71))).isFalse();
    }
}
