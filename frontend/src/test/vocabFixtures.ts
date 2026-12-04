import type { DictionaryWord, QueueCard, SrsQueue, Streak, VocabCategory, VocabStats, WordProgress } from '../lib/types';

export const dw = (id: string, hanzi: string, pinyin: string, tones: number[], meaningUz: string, category: string, extra: Partial<DictionaryWord> = {}): DictionaryWord => ({
  id, hanzi, pinyin, tones, partOfSpeech: 'NOUN', meaningUz, meaningEn: 'en', hsk3Level: 1, category,
  reviewStatus: 'SOURCE_VERIFIED', uzReviewStatus: 'DRAFT', examples: [], lessons: [], ...extra,
});

export const words: DictionaryWord[] = [
  dw('w-nihao', '你好', 'nǐ hǎo', [3, 3], 'salom', 'GREETINGS', { meaningEn: 'hello', partOfSpeech: 'PHRASE',
    examples: [{ id: 's1', hanzi: '你好！', pinyin: 'Nǐ hǎo!', translationUz: 'Salom!', reviewStatus: 'SOURCE_VERIFIED', uzReviewStatus: 'DRAFT' }],
    lessons: [{ code: 'tone-changes', titleUz: 'Ohang oʻzgarishlari' }] }),
  dw('w-nv', '女', 'nǚ', [3], 'ayol', 'PEOPLE', { meaningEn: 'woman' }),
  dw('w-cha', '茶', 'chá', [2], 'choy', 'FOOD', { meaningEn: 'tea' }),
  dw('w-san', '三', 'sān', [1], 'uch', 'NUMBERS', { meaningEn: 'three', partOfSpeech: 'NUMERAL' }),
];

export const categories: VocabCategory[] = [
  { code: 'GREETINGS', position: 1, titleUz: 'Salomlashish va odob', wordCount: 1 },
  { code: 'PEOPLE', position: 2, titleUz: 'Odamlar va oila', wordCount: 1 },
  { code: 'NUMBERS', position: 5, titleUz: 'Sonlar va hisob', wordCount: 1 },
  { code: 'FOOD', position: 7, titleUz: 'Ovqat va ichimliklar', wordCount: 1 },
];

export const progress: WordProgress[] = [
  { vocabularyId: 'w-nihao', state: 'REVIEW', dueAt: '2026-12-10T06:00:00Z', lastReviewAt: '2026-12-02T06:00:00Z', reps: 3,
    lapses: 0, stability: 8.3, difficulty: 3.1, retrievability: 0.95, flaggedDifficult: false, difficult: false, introducedOn: '2026-12-01' },
  { vocabularyId: 'w-nv', state: 'RELEARNING', dueAt: '2026-12-04T06:10:00Z', lastReviewAt: '2026-12-04T06:00:00Z', reps: 6,
    lapses: 2, stability: 0.4, difficulty: 8.9, retrievability: 0.99, flaggedDifficult: false, difficult: true, introducedOn: '2026-12-01' },
];

const previews = { AGAIN: 60, HARD: 330, GOOD: 600, EASY: 8 * 86400 };
export const card = (w: DictionaryWord, kind: QueueCard['kind']): QueueCard => ({
  vocabularyId: w.id, kind, word: w, previews: kind === 'REVIEW' ? { AGAIN: 600, HARD: 3 * 86400, GOOD: 9 * 86400, EASY: 30 * 86400 } : previews, flaggedDifficult: false,
});

export const queue = (cards: QueueCard[], extra: Partial<SrsQueue> = {}): SrsQueue => ({
  mode: 'DAILY', localDate: '2026-12-04', timezone: 'Asia/Tashkent', dayEndsAt: '2026-12-04T23:00:00Z',
  counts: { learning: 0, review: cards.filter((c) => c.kind === 'REVIEW').length, newCards: cards.filter((c) => c.kind === 'NEW').length,
    newIntroducedToday: 2, newPerDay: 10 },
  cards, ...extra,
});

export const streak = (current = 3, activeToday = true): Streak => ({
  current, longest: 5, activeToday,
  lastSevenDays: ['2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'].map((date, i) => ({
    date, active: i >= 7 - current - (activeToday ? 0 : 1) && (activeToday || i < 6), reviews: 5, newWords: 2 })),
});

export const stats = (overrides: Partial<VocabStats> = {}): VocabStats => ({
  localDate: '2026-12-04', timezone: 'Asia/Tashkent', totalWords: 131, notStarted: 120, learning: 3, review: 8, mature: 2,
  difficult: 1, reviewsToday: 12, newToday: 2, newPerDay: 10, dueNow: 4, dueToday: 4, dueTomorrow: 6,
  trueRetention7d: { percent: 88, passed: 22, total: 25 }, trueRetention30d: { percent: 86, passed: 43, total: 50 },
  predictedRetentionPercent: 92, totalReviews: 80, ratingCounts: { AGAIN: 9, HARD: 11, GOOD: 45, EASY: 15 },
  averageSecondsPerReview: 6, reviewSeconds: 1500,
  forecast: Array.from({ length: 7 }, (_, i) => ({ date: `2026-12-${String(4 + i).padStart(2, '0')}`, due: [4, 6, 0, 3, 1, 0, 2][i]! })),
  history: Array.from({ length: 30 }, (_, i) => {
    const d = new Date(Date.UTC(2026, 10, 5 + i));
    return { date: d.toISOString().slice(0, 10), active: i % 3 !== 0, reviews: i % 3 === 0 ? 0 : 5 + (i % 4), newWords: 1 };
  }),
  streak: streak(), ...overrides,
});
