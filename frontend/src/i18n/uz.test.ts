import { describe, expect, it } from 'vitest';
import { errorMessage, uz } from './uz';

// Error codes emitted by the backend (uz.hanyu.common.ErrorCode) plus client-side codes.
const BACKEND_CODES = [
  'VALIDATION_FAILED', 'BAD_REQUEST', 'UNAUTHORIZED', 'FORBIDDEN', 'NOT_FOUND',
  'RATE_LIMITED', 'SERVICE_UNAVAILABLE', 'INTERNAL_ERROR', 'EMAIL_TAKEN', 'INVALID_CREDENTIALS',
  'ACCOUNT_DISABLED', 'INVALID_REFRESH_TOKEN', 'REFRESH_CONFLICT', 'WRONG_CURRENT_PASSWORD',
  'LESSON_LOCKED', 'ATTEMPT_CLOSED', 'ALREADY_ANSWERED', 'INVALID_ANSWER', 'ASSESSMENT_INCOMPLETE',
  'ATTEMPT_NOT_COMPLETED', 'SESSION_CLOSED', 'WORD_NOT_STARTED', 'DRILL_ITEM_INVALID', 'DRILL_ITEM_EXPIRED',
];

describe('uz i18n', () => {
  it('has an Uzbek message for every backend error code', () => {
    for (const code of BACKEND_CODES) expect(errorMessage(code)).not.toBe(uz.errors.UNKNOWN);
  });

  it('falls back to a generic message for unknown codes', () => {
    expect(errorMessage('SOMETHING_NEW')).toBe(uz.errors.UNKNOWN);
    expect(errorMessage(undefined)).toBe(uz.errors.UNKNOWN);
  });

  it('uses the official oʻ/gʻ letter (U+02BB), not ASCII apostrophes', () => {
    const all = JSON.stringify(uz);
    expect(all).not.toMatch(/[og]'/);
  });

  it('names every exercise topic and type the backend uses', () => {
    // Mirrors the CHECK constraints in V3__lesson_engine.sql.
    expect(Object.keys(uz.topics).sort()).toEqual([
      'DATES', 'FINALS', 'GREETINGS', 'INITIALS', 'INTRODUCTIONS', 'NUMBERS', 'PINYIN', 'PRONUNCIATION',
      'QUESTIONS', 'SENTENCE_STRUCTURE', 'TIME', 'TONES', 'TONE_CHANGES', 'VOCABULARY',
    ]);
    expect(Object.keys(uz.exercise.typeLabel)).toHaveLength(7);
  });

  it('names every learning goal and weekday the backend accepts', () => {
    // Mirrors uz.hanyu.user.LearningGoal and java.time.DayOfWeek.
    expect(Object.keys(uz.goals).sort()).toEqual(
      ['CONVERSATION', 'HSK_EXAM', 'LIVE_IN_CHINA', 'STUDY', 'TRAVEL', 'WORK'],
    );
    expect(Object.keys(uz.weekdays)).toEqual(
      ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'],
    );
  });
});
