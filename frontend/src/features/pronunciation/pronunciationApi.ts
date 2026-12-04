import { authed } from '../../lib/api';
import { contentGet, downloadPaths } from '../../lib/contentCache';
import type { DrillAnswer, DrillSet, DrillType, PinyinChart, ToneStats } from '../../lib/types';

export const PINYIN_CHART = '/api/v1/pinyin/chart';

export const pronunciationApi = {
  chart: (signal?: AbortSignal) => contentGet<PinyinChart>(PINYIN_CHART, signal),
  download: () => downloadPaths([PINYIN_CHART]),
  drill: (type: DrillType, count = 10, signal?: AbortSignal) =>
    authed<DrillSet>(`/api/v1/tones/drill?type=${type}&count=${count}`, { signal }),
  answer: (token: string, choice: string, responseMs: number) =>
    authed<DrillAnswer>('/api/v1/tones/answers', { method: 'POST', body: { token, choice, responseMs } }),
  stats: (signal?: AbortSignal) => authed<ToneStats>('/api/v1/tones/stats', { signal }),
};

/** "3-5" → "3 + 0" style label is left to the UI; this gives the tone mark symbol for 1–5. */
export const TONE_SYMBOL: Record<string, string> = { '1': 'ˉ', '2': 'ˊ', '3': 'ˇ', '4': 'ˋ', '5': '·' };
