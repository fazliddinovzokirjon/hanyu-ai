import { describe, expect, it } from 'vitest';
import { formatDateUz, isEmailValid, isPasswordValid } from './validation';

describe('validation helpers', () => {
  it('formats dates with Uzbek month names in the user timezone', () => {
    expect(formatDateUz('2026-12-03T16:00:00Z', 'Asia/Tashkent')).toBe('3-dekabr, 2026');
    // 21:30 UTC on 31 Dec is already 1 Jan in Tashkent (UTC+5).
    expect(formatDateUz('2026-12-31T21:30:00Z', 'Asia/Tashkent')).toBe('1-yanvar, 2027');
  });

  it('mirrors the backend password policy', () => {
    expect(isPasswordValid('Xitoy2025')).toBe(true);
    expect(isPasswordValid('short1a')).toBe(false);
    expect(isPasswordValid('onlyletters')).toBe(false);
    expect(isPasswordValid('12345678')).toBe(false);
    expect(isPasswordValid('a1' + 'ü'.repeat(36))).toBe(false); // 74 UTF-8 bytes > BCrypt's 72
  });

  it('accepts ordinary e-mail addresses only', () => {
    expect(isEmailValid('ali@example.uz')).toBe(true);
    expect(isEmailValid('ali@')).toBe(false);
  });
});
