import { uz } from '../i18n/uz';
import { ApiError } from './api';

/** Mirrors the backend password policy (uz.hanyu.common.validation.PasswordPolicyValidator). */
export function passwordChecks(pw: string) {
  const bytes = new TextEncoder().encode(pw).length;
  return {
    length: [...pw].length >= 8 && bytes <= 72,
    letter: /\p{L}/u.test(pw),
    digit: /\p{Nd}/u.test(pw),
  };
}

export function isPasswordValid(pw: string): boolean {
  const c = passwordChecks(pw);
  return pw.trim().length > 0 && c.length && c.letter && c.digit;
}

export function isEmailValid(email: string): boolean {
  const e = email.trim();
  return e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
}

/** Server-side Bean Validation codes → Uzbek message. */
export function fieldMessage(code: string): string {
  switch (code) {
    case 'NotBlank':
    case 'NotNull':
    case 'NotEmpty':
      return uz.fields.required;
    case 'Email':
      return uz.fields.email;
    case 'ValidPassword':
      return uz.fields.password;
    case 'Size':
      return uz.fields.tooLong;
    case 'ValidTimezone':
      return uz.fields.timezone;
    default:
      return uz.fields.invalid;
  }
}

export function serverFieldErrors(e: unknown): Record<string, string> {
  if (!(e instanceof ApiError)) return {};
  return Object.fromEntries(e.fieldErrors.map((f) => [f.field, fieldMessage(f.code)]));
}

/** Common IANA zones first, then everything the browser knows. */
export const COMMON_TIMEZONES = ['Asia/Tashkent', 'Asia/Samarkand', 'Asia/Shanghai', 'Asia/Urumqi', 'Asia/Hong_Kong'];

export function allTimezones(): string[] {
  let zones: string[] = [];
  try {
    zones = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? [];
  } catch {
    zones = [];
  }
  const rest = zones.filter((z) => z.includes('/') && !COMMON_TIMEZONES.includes(z));
  return [...COMMON_TIMEZONES, ...rest];
}

export function detectTimezone(): string | undefined {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz && tz.includes('/') ? tz : undefined;
  } catch {
    return undefined;
  }
}

const UZ_MONTHS = [
  'yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun',
  'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr',
];

/**
 * "3-dekabr, 2026". Browsers ship incomplete ICU data for Uzbek (Chromium renders
 * "2026 M12 3"), so the month names are spelled out here.
 */
export function formatDateUz(iso: string, timeZone?: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: 'numeric', day: 'numeric', timeZone })
    .formatToParts(new Date(iso));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return `${get('day')}-${UZ_MONTHS[get('month') - 1]}, ${get('year')}`;
}
