import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SrsSession } from '../lib/types';
import { formatInterval, normalizePinyin } from '../features/vocab/vocabApi';
import { uz } from '../i18n/uz';
import { mockApi, type Call } from './fixtures';
import { jsonResponse, renderRoute } from './renderRoute';
import { card, categories, progress, queue, stats, words } from './vocabFixtures';

const session = (o: Partial<SrsSession> = {}): SrsSession => ({
  id: 'sess-1', mode: 'DAILY', localDate: '2026-12-04', startedAt: '2026-12-04T06:00:00Z', newCount: 0, reviewCount: 0,
  againCount: 0, hardCount: 0, goodCount: 0, easyCount: 0, activeSeconds: 0, ...o,
});

const reviewOk = (call: Call) => {
  const b = call.body as { vocabularyId: string; rating: string };
  return jsonResponse({ reviewId: 'r', vocabularyId: b.vocabularyId, rating: b.rating, stateBefore: 'NEW', state: 'REVIEW',
    dueAt: '2026-12-12T06:00:00Z', intervalSeconds: 8 * 86400, stability: 8, difficulty: 3, reps: 1, lapses: 0, wasNew: true, replayed: false });
};

function installCaches() {
  const store = new Map<string, string>();
  const cache = {
    put: async (url: string, res: Response) => void store.set(url, await res.text()),
    match: async (url: string) => (store.has(url) ? new Response(store.get(url)) : undefined),
  };
  Object.defineProperty(window, 'caches', { configurable: true, value: { open: async () => cache } });
}

afterEach(() => {
  // @ts-expect-error jsdom stub cleanup
  delete window.caches;
});

describe('helpers', () => {
  it('normalises pinyin exactly like the server search column', () => {
    expect(normalizePinyin('Nǐ hǎo')).toBe('nihao');
    expect(normalizePinyin('NI HAO')).toBe('nihao');
    expect(normalizePinyin('nǚ')).toBe('nv');
    expect(normalizePinyin('nü')).toBe('nv');
    expect(normalizePinyin('lu:3')).toBe('lv');
    expect(normalizePinyin('你好')).toBe('');
  });

  it('formats intervals for the rating buttons in Uzbek', () => {
    const u = uz.vocab.units;
    expect(formatInterval(60, u)).toBe('1 daq');
    expect(formatInterval(330, u)).toBe('6 daq');
    expect(formatInterval(5 * 3600, u)).toBe('5 soat');
    expect(formatInterval(8 * 86400, u)).toBe('8 kun');
    expect(formatInterval(65 * 86400, u)).toBe('2 oy');
    expect(formatInterval(400 * 86400, u)).toBe('1.1 yil');
  });
});

describe('vocabulary hub', () => {
  it('shows today’s queue, streak and difficult words from real stats', async () => {
    mockApi(
      {
        'GET /api/v1/srs/stats': () => jsonResponse(stats()),
        'GET /api/v1/srs/queue?mode=DAILY': () => jsonResponse(queue([card(words[1]!, 'REVIEW'), card(words[2]!, 'NEW'), card(words[3]!, 'NEW')])),
      },
      { session: true },
    );
    renderRoute('/practice');
    expect(await screen.findByRole('heading', { name: 'Lugʻat va takrorlash' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: /Takrorlashni boshlash/ })).toHaveAttribute('href', '/practice/review');
    expect(screen.getByText('Bugun 2/10 ta yangi soʻz · Bugun 12 ta takrorlash')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '3 kunlik seriya' })).toBeInTheDocument();
    expect(screen.getByText('Bugun bajarildi')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Qiyin soʻzlarni mashq qilish' })).toHaveAttribute('href', '/practice/review?mode=difficult');
    expect(screen.getByRole('link', { name: /131 ta tekshirilgan soʻz/ })).toBeInTheDocument();
  });

  it('says honestly when everything is done and when the next review is', async () => {
    mockApi(
      {
        'GET /api/v1/srs/stats': () => jsonResponse(stats({ dueNow: 0, difficult: 0 })),
        'GET /api/v1/srs/queue?mode=DAILY': () => jsonResponse(queue([], { nextDueAt: new Date(Date.now() + 9 * 60_000).toISOString() })),
      },
      { session: true },
    );
    renderRoute('/practice');
    expect(await screen.findByText('Bugungi takrorlashlar tugadi!')).toBeInTheDocument();
    expect(screen.getByText(/Keyingi takrorlash: 9 daq/)).toBeInTheDocument();
    expect(screen.getByText('Hozircha qiyin soʻz yoʻq.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Takrorlashni boshlash/ })).toBeNull();
  });
});

describe('review session', () => {
  beforeEach(() => {
    window.scrollTo = () => undefined;
  });

  it('hides the answer until revealed, rates with previews, refetches learning cards and finishes', async () => {
    let queueCalls = 0;
    const reviews: unknown[] = [];
    const { calls } = mockApi(
      {
        'POST /api/v1/srs/sessions': () => jsonResponse(session(), 201),
        'GET /api/v1/srs/queue?mode=DAILY': () => {
          queueCalls += 1;
          return jsonResponse(queueCalls === 1 ? queue([card(words[0]!, 'REVIEW'), card(words[2]!, 'NEW')]) : queue([]));
        },
        'POST /api/v1/srs/reviews': (c) => {
          reviews.push(c.body);
          return reviewOk(c);
        },
        'POST /api/v1/srs/sessions/sess-1/finish': () => jsonResponse(session({ newCount: 1, reviewCount: 1, goodCount: 1, easyCount: 1, endedAt: '2026-12-04T06:05:00Z' })),
      },
      { session: true },
    );
    renderRoute('/practice/review');

    // Front: characters only. The answer is not in the DOM at all.
    expect(await screen.findByText('你好')).toBeInTheDocument();
    expect(screen.queryByTestId('card-back')).toBeNull();
    expect(screen.queryByText('salom')).toBeNull();
    expect(screen.queryByRole('button', { name: /Esladim/ })).toBeNull();
    expect(screen.getByText('Takrorlash', { exact: false })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Javobni koʻrsatish' }));
    expect(screen.getByTestId('card-back')).toHaveTextContent('salom');
    expect(screen.getByText('Salom!')).toBeInTheDocument(); // example sentence
    expect(screen.getByRole('button', { name: /Qiyin — Qiyinchilik bilan esladim, 3 kun \(2\)/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^Esladim/ }));

    // Second card: keyboard — space reveals, 4 = Easy.
    expect(await screen.findByText('茶')).toBeInTheDocument();
    expect(screen.queryByTestId('card-back')).toBeNull();
    fireEvent.keyDown(window, { key: ' ' });
    expect(await screen.findByTestId('card-back')).toHaveTextContent('choy');
    expect(screen.getByRole('button', { name: /Oson — Darhol esladim, 8 kun/ })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: '4' });

    // Queue exhausted → refetch (learning steps) → empty → finish with a summary.
    expect(await screen.findByRole('heading', { name: 'Mashgʻulot yakunlandi' })).toBeInTheDocument();
    expect(screen.getByText('2 ta karta koʻrib chiqildi')).toBeInTheDocument();
    expect(queueCalls).toBe(2);
    expect(reviews).toHaveLength(2);
    expect(reviews[0]).toMatchObject({ vocabularyId: 'w-nihao', rating: 'GOOD', sessionId: 'sess-1' });
    expect(reviews[1]).toMatchObject({ vocabularyId: 'w-cha', rating: 'EASY', sessionId: 'sess-1' });
    const ids = (reviews as { clientReviewId: string }[]).map((r) => r.clientReviewId);
    expect(new Set(ids).size).toBe(2);
    expect(typeof (calls.find((c) => c.url.endsWith('/finish'))!.body as { activeSeconds: number }).activeSeconds).toBe('number');
  });

  it('retries a failed rating with the same client id so it is applied once', async () => {
    let attempt = 0;
    const ids: string[] = [];
    mockApi(
      {
        'POST /api/v1/srs/sessions': () => jsonResponse(session({ mode: 'DIFFICULT' }), 201),
        'GET /api/v1/srs/queue?mode=DIFFICULT': () => jsonResponse(queue([card(words[1]!, 'RELEARNING')], { mode: 'DIFFICULT' })),
        'POST /api/v1/srs/reviews': (c) => {
          ids.push((c.body as { clientReviewId: string }).clientReviewId);
          attempt += 1;
          return attempt === 1 ? Promise.reject(new TypeError('Failed to fetch')) : reviewOk(c);
        },
        'POST /api/v1/srs/sessions/sess-1/finish': () => jsonResponse(session({ reviewCount: 1, againCount: 1 })),
      },
      { session: true },
    );
    renderRoute('/practice/review?mode=difficult');
    await userEvent.click(await screen.findByRole('button', { name: 'Javobni koʻrsatish' }));
    await userEvent.click(screen.getByRole('button', { name: /^Qayta/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('bir xil baho ikki marta hisoblanmaydi');
    await userEvent.click(screen.getByRole('button', { name: /^Qayta/ }));
    expect(await screen.findByRole('heading', { name: 'Mashgʻulot yakunlandi' })).toBeInTheDocument();
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
  });

  it('studies specific words chosen in the dictionary', async () => {
    const { calls } = mockApi(
      {
        'POST /api/v1/srs/sessions': () => jsonResponse(session({ mode: 'EXTRA' }), 201),
        'GET /api/v1/srs/cards?ids=w-san': () => jsonResponse(queue([card(words[3]!, 'NEW')], { mode: 'EXTRA' })),
      },
      { session: true },
    );
    renderRoute('/practice/review?ids=w-san');
    expect(await screen.findByText('三')).toBeInTheDocument();
    expect((calls.find((c) => c.url === '/api/v1/srs/sessions')!.body as { mode: string }).mode).toBe('EXTRA');
  });
});

describe('dictionary', () => {
  const handlers = (withProgress = true) => ({
    'GET /api/v1/vocabulary/all': () => jsonResponse(words),
    'GET /api/v1/vocabulary/categories': () => jsonResponse(categories),
    'GET /api/v1/srs/progress': () => (withProgress ? jsonResponse(progress) : Promise.reject(new TypeError('Failed to fetch'))),
  });

  it('searches by pinyin with or without tones, Uzbek or characters, and filters by category and status', async () => {
    mockApi(handlers(), { session: true });
    renderRoute('/practice/words');
    expect(await screen.findByText('4 ta soʻz')).toBeInTheDocument();
    const search = screen.getByRole('searchbox');
    await userEvent.type(search, 'ni hao');
    expect(screen.getByText('1 ta soʻz')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /你好/ })).toHaveAttribute('href', '/practice/words/w-nihao');
    await userEvent.clear(search);
    await userEvent.type(search, 'nv');
    expect(screen.getByRole('link', { name: /女/ })).toBeInTheDocument();
    await userEvent.clear(search);
    await userEvent.type(search, 'choy');
    expect(screen.getByRole('link', { name: /茶/ })).toBeInTheDocument();
    await userEvent.clear(search);

    await userEvent.selectOptions(screen.getByLabelText('Barcha mavzular'), 'NUMBERS');
    expect(screen.getByText('1 ta soʻz')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /三/ })).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Barcha mavzular'), '');

    await userEvent.selectOptions(screen.getByLabelText('Hammasi'), 'DIFFICULT');
    const list = screen.getByRole('list', { name: 'Lugʻat' });
    expect(within(list).getAllByRole('link')).toHaveLength(1);
    expect(within(list).getByRole('link', { name: /女.*Qiyin/ })).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Hammasi'), 'NEW');
    expect(screen.getByText('2 ta soʻz')).toBeInTheDocument();
  });

  it('works offline from the saved copy, without personal progress', async () => {
    installCaches();
    let online = true;
    mockApi({
      'GET /api/v1/vocabulary/all': () => (online ? jsonResponse(words) : Promise.reject(new TypeError('Failed to fetch'))),
      'GET /api/v1/vocabulary/categories': () => (online ? jsonResponse(categories) : Promise.reject(new TypeError('Failed to fetch'))),
      'GET /api/v1/srs/progress': () => (online ? jsonResponse(progress) : Promise.reject(new TypeError('Failed to fetch'))),
    }, { session: true });
    const first = renderRoute('/practice/words');
    await screen.findByText('4 ta soʻz');
    first.unmount();
    online = false;
    renderRoute('/practice/words');
    expect(await screen.findByText(/oʻrganish holati koʻrsatilmaydi/)).toBeInTheDocument();
    expect(screen.getByText('4 ta soʻz')).toBeInTheDocument();
    expect(screen.getByLabelText('Hammasi')).toBeDisabled();
  });

  it('word page shows real scheduling data and toggles the difficult flag', async () => {
    const puts: unknown[] = [];
    mockApi({
      ...handlers(),
      'PUT /api/v1/srs/words/w-nihao/difficult': (c) => {
        puts.push(c.body);
        return jsonResponse({ ...progress[0], flaggedDifficult: true, difficult: true });
      },
    }, { session: true });
    renderRoute('/practice/words/w-nihao');
    expect(await screen.findByText('Hozir eslash ehtimoli: 95%')).toBeInTheDocument();
    expect(screen.getByText('3 marta takrorlangan, 0 marta unutilgan')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ohang oʻzgarishlari' })).toHaveAttribute('href', '/learn/lessons/tone-changes');
    await userEvent.click(screen.getByRole('button', { name: 'Qiyin deb belgilash' }));
    expect(await screen.findByRole('button', { name: 'Qiyin belgisini olib tashlash' })).toHaveAttribute('aria-pressed', 'true');
    expect(puts).toEqual([{ flagged: true }]);
  });

  it('a word not started yet offers to learn it now', async () => {
    mockApi(handlers(), { session: true });
    const { router } = renderRoute('/practice/words/w-cha');
    expect(await screen.findByText('Hali oʻrganilmagan')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Qiyin deb belgilash' })).toBeNull();
    mockApi({
      ...handlers(),
      'POST /api/v1/srs/sessions': () => jsonResponse(session({ mode: 'EXTRA' }), 201),
      'GET /api/v1/srs/cards?ids=w-cha': () => jsonResponse(queue([card(words[2]!, 'NEW')], { mode: 'EXTRA' })),
    }, { session: true });
    await userEvent.click(screen.getByRole('button', { name: 'Hozir mashq qilish' }));
    await waitFor(() => expect(router.state.location.search).toBe('?ids=w-cha'));
  });
});

describe('statistics', () => {
  it('shows true retention with sample sizes, predicted retention, states and accessible charts', async () => {
    mockApi({ 'GET /api/v1/srs/stats': () => jsonResponse(stats()) }, { session: true });
    renderRoute('/practice/stats');
    expect(await screen.findByRole('heading', { name: 'Lugʻat statistikasi' })).toBeInTheDocument();
    expect(screen.getByText('88%')).toBeInTheDocument();
    expect(screen.getByText('25 tadan 22 tasi')).toBeInTheDocument();
    expect(screen.getByText('92%')).toBeInTheDocument();
    const forecast = screen.getByRole('table', { name: /Keyingi 7 kun/ });
    expect(within(forecast).getAllByRole('row')).toHaveLength(7);
    expect(within(forecast).getByRole('row', { name: /5-dekabr 6/ })).toBeInTheDocument();
    expect(within(screen.getByRole('table', { name: /Soʻnggi 30 kun/ })).getAllByRole('row')).toHaveLength(30);
    expect(screen.getByText('6 soniya')).toBeInTheDocument();
    expect(screen.getByText('25 daqiqa')).toBeInTheDocument();
  });

  it('never invents numbers when there is no data', async () => {
    mockApi({ 'GET /api/v1/srs/stats': () => jsonResponse(stats({
      trueRetention7d: { passed: 0, total: 0 }, trueRetention30d: { passed: 0, total: 0 }, predictedRetentionPercent: undefined,
      averageSecondsPerReview: undefined, totalReviews: 0 })) }, { session: true });
    renderRoute('/practice/stats');
    expect(await screen.findAllByText('Maʼlumot hali yetarli emas')).toHaveLength(2);
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(4);
  });
});

describe('home', () => {
  it('shows the streak and today’s vocabulary work', async () => {
    mockApi({ 'GET /api/v1/srs/stats': () => jsonResponse(stats()) }, { session: true });
    renderRoute('/');
    expect(await screen.findByRole('heading', { name: '3 kunlik seriya' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Lugʻat va takrorlash.*Takrorlashga tayyor: 4/ })).toHaveAttribute('href', '/practice');
  });
});

describe('review session race', () => {
  it('never shows the last rated card again while the next queue is loading', async () => {
    let release: () => void = () => undefined;
    let queueCalls = 0;
    const reviews: unknown[] = [];
    mockApi(
      {
        'POST /api/v1/srs/sessions': () => jsonResponse(session(), 201),
        'GET /api/v1/srs/queue?mode=DAILY': () => {
          queueCalls += 1;
          if (queueCalls === 1) return jsonResponse(queue([card(words[2]!, 'NEW')]));
          return new Promise<Response>((resolve) => {
            release = () => resolve(jsonResponse(queue([])));
          });
        },
        'POST /api/v1/srs/reviews': (c) => {
          reviews.push(c.body);
          return reviewOk(c);
        },
        'POST /api/v1/srs/sessions/sess-1/finish': () => jsonResponse(session({ newCount: 1, goodCount: 1 })),
      },
      { session: true },
    );
    renderRoute('/practice/review');
    await userEvent.click(await screen.findByRole('button', { name: 'Javobni koʻrsatish' }));
    await userEvent.click(screen.getByRole('button', { name: /^Esladim/ }));
    await waitFor(() => expect(queueCalls).toBe(2));
    expect(screen.queryByText('茶')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Javobni koʻrsatish' })).toBeNull();
    release();
    expect(await screen.findByRole('heading', { name: 'Mashgʻulot yakunlandi' })).toBeInTheDocument();
    expect(reviews).toHaveLength(1);
  });
});


describe('dictionary without an account', () => {
  it('is readable signed out and never requests personal progress', async () => {
    const { calls } = mockApi({
      'GET /api/v1/vocabulary/all': () => jsonResponse(words),
      'GET /api/v1/vocabulary/categories': () => jsonResponse(categories),
    });
    renderRoute('/practice/words');
    expect(await screen.findByText('4 ta soʻz')).toBeInTheDocument();
    expect(screen.getByText(/holatini koʻrish uchun tizimga kiring/)).toBeInTheDocument();
    expect(calls.some((c) => c.url.startsWith('/api/v1/srs'))).toBe(false);
  });
});
