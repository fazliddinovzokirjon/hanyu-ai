import { authed } from '../../lib/api';
import { contentGet, downloadPaths } from '../../lib/contentCache';
import type { DictionaryWord, ReviewResult, SrsQueue, SrsRating, SrsSession, Streak, VocabCategory, VocabStats, WordProgress } from '../../lib/types';

export const VOCAB_ALL = '/api/v1/vocabulary/all';
export const VOCAB_CATEGORIES = '/api/v1/vocabulary/categories';

export const vocabApi = {
  all: (signal?: AbortSignal) => contentGet<DictionaryWord[]>(VOCAB_ALL, signal),
  categories: (signal?: AbortSignal) => contentGet<VocabCategory[]>(VOCAB_CATEGORIES, signal),
  download: () => downloadPaths([VOCAB_ALL, VOCAB_CATEGORIES]),
  progress: (signal?: AbortSignal) => authed<WordProgress[]>('/api/v1/srs/progress', { signal }),
  queue: (mode: 'DAILY' | 'DIFFICULT', signal?: AbortSignal) => authed<SrsQueue>(`/api/v1/srs/queue?mode=${mode}`, { signal }),
  cards: (ids: string[], signal?: AbortSignal) => authed<SrsQueue>(`/api/v1/srs/cards?ids=${ids.join(',')}`, { signal }),
  startSession: (mode: 'DAILY' | 'DIFFICULT' | 'EXTRA') => authed<SrsSession>('/api/v1/srs/sessions', { method: 'POST', body: { mode } }),
  finishSession: (id: string, activeSeconds: number) =>
    authed<SrsSession>(`/api/v1/srs/sessions/${id}/finish`, { method: 'POST', body: { activeSeconds } }),
  review: (body: { clientReviewId: string; vocabularyId: string; rating: SrsRating; sessionId?: string; durationMs?: number }) =>
    authed<ReviewResult>('/api/v1/srs/reviews', { method: 'POST', body }),
  flag: (id: string, flagged: boolean) => authed<WordProgress>(`/api/v1/srs/words/${id}/difficult`, { method: 'PUT', body: { flagged } }),
  stats: (signal?: AbortSignal) => authed<VocabStats>('/api/v1/srs/stats', { signal }),
  streak: (signal?: AbortSignal) => authed<Streak>('/api/v1/srs/streak', { signal }),
};

/** Same rule as the server's pinyin_search column: lower-case, no tone marks, no spaces, ü → v. */
export function normalizePinyin(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/u\u0308/g, 'v')
    .replace(/u:/g, 'v')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z]/g, '');
}

export function matches(word: DictionaryWord, query: string): boolean {
  const q = query.trim();
  if (!q) return true;
  const py = normalizePinyin(q);
  const lower = q.toLowerCase();
  return (
    word.hanzi.includes(q) ||
    (py !== '' && normalizePinyin(word.pinyin).includes(py)) ||
    word.meaningUz.toLowerCase().includes(lower) ||
    (word.meaningEn ?? '').toLowerCase().includes(lower)
  );
}

/** "1 daq", "6 soat", "3 kun", "2 oy" — human interval for rating buttons. */
export function formatInterval(seconds: number, t: { min: string; hour: string; day: string; month: string; year: string }): string {
  if (seconds < 3600) return `${Math.max(1, Math.round(seconds / 60))} ${t.min}`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)} ${t.hour}`;
  const days = Math.round(seconds / 86400);
  if (days < 30) return `${days} ${t.day}`;
  if (days < 365) return `${Math.round(days / 30)} ${t.month}`;
  return `${(days / 365).toFixed(1).replace(/\.0$/, '')} ${t.year}`;
}

export function newClientId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));
}
