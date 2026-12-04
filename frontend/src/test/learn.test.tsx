import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AnswerResult } from '../lib/types';
import { mockApi, type Call } from './fixtures';
import { attempt, course, courseProgress, emptySummary, lesson, result, summary } from './learnFixtures';
import { jsonResponse, renderRoute } from './renderRoute';

const answerFor = (correct: boolean, solution: AnswerResult['solution'], explanationUz?: string) =>
  (call: Call): Response => {
    const body = call.body as { exerciseId: string; answer: { skipped?: boolean } };
    const skipped = body.answer.skipped === true;
    return jsonResponse({ exerciseId: body.exerciseId, correct: correct && !skipped, skipped, solution, explanationUz });
  };

/** Minimal Cache Storage for jsdom (the browser API the offline copies use). */
function installCaches() {
  const store = new Map<string, string>();
  const cache = {
    put: async (url: string, res: Response) => void store.set(url, await res.text()),
    match: async (url: string) => (store.has(url) ? new Response(store.get(url)) : undefined),
  };
  Object.defineProperty(window, 'caches', { configurable: true, value: { open: async () => cache } });
  return store;
}

afterEach(() => {
  // @ts-expect-error test cleanup of the jsdom stub
  delete window.caches;
});

describe('course overview (signed in)', () => {
  it('overlays real progress: completed, available and locked lessons, next lesson', async () => {
    mockApi(
      {
        'GET /api/v1/courses/zh-practical': () => jsonResponse(course),
        'GET /api/v1/progress/courses/zh-practical': () => jsonResponse(courseProgress),
      },
      { session: true },
    );
    renderRoute('/learn');
    expect(await screen.findByText('3 ta darsdan 1 tasi yakunlangan')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Keyingi dars: Toʻrt ohang/ })).toHaveAttribute('href', '/learn/lessons/tones');
    const done = screen.getByRole('link', { name: /Pinyin va xitoycha boʻgʻin/ });
    expect(done).toHaveTextContent('Yakunlangan');
    expect(done).toHaveTextContent('Eng yaxshi natija: 83%');
    expect(screen.getByRole('link', { name: /Bosh tovushlar/ })).toHaveTextContent('Avval: Toʻrt ohang va neytral ohang');
  });

  it('downloads every lesson of a stage for offline use', async () => {
    installCaches();
    const { calls } = mockApi({
      'GET /api/v1/courses/zh-practical': () => jsonResponse(course),
      'GET /api/v1/lessons/pinyin-intro': () => jsonResponse(lesson),
      'GET /api/v1/lessons/tones': () => jsonResponse({ ...lesson, code: 'tones' }),
      'GET /api/v1/lessons/initials': () => jsonResponse({ ...lesson, code: 'initials' }),
    });
    renderRoute('/learn');
    await userEvent.click(await screen.findByRole('button', { name: /oflayn uchun yuklab olish/ }));
    expect(await screen.findByText('Darslar oflayn uchun saqlandi')).toBeInTheDocument();
    expect(calls.filter((c) => c.url.startsWith('/api/v1/lessons/'))).toHaveLength(3);
  });
});

describe('lesson details', () => {
  it('shows objectives, content, honest draft notice and sources; anonymous users are asked to sign in', async () => {
    mockApi({ 'GET /api/v1/lessons/pinyin-intro': () => jsonResponse(lesson) });
    renderRoute('/learn/lessons/pinyin-intro');
    expect(await screen.findByRole('heading', { level: 1, name: 'Pinyin va xitoycha boʻgʻin' })).toBeInTheDocument();
    expect(screen.getByText('Ieroglif va pinyin farqini tushuntira olish')).toBeInTheDocument();
    expect(screen.getByText('Oʻtish bali: 70%')).toBeInTheDocument();
    expect(screen.getByText(/mutaxassis tomonidan koʻrib chiqilmagan/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'CC-CEDICT' })).toBeInTheDocument();
    expect(screen.getByText('Pinyin — talaffuz yozuvi.')).toBeInTheDocument();
    expect(screen.getByText('ot')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /natijani saqlash uchun kiring/ })).toHaveAttribute('href', '/login');
  });

  it('locked lessons explain which lessons to finish first', async () => {
    mockApi(
      {
        'GET /api/v1/lessons/initials': () =>
          jsonResponse({ ...lesson, code: 'initials', titleUz: 'Bosh tovushlar', prerequisites: [{ code: 'tones', titleUz: 'Toʻrt ohang va neytral ohang' }] }),
        'GET /api/v1/progress/courses/zh-practical': () => jsonResponse(courseProgress),
        'GET /api/v1/progress/summary?course=zh-practical': () => jsonResponse(summary()),
      },
      { session: true },
    );
    renderRoute('/learn/lessons/initials');
    expect(await screen.findByText('Bu dars yopiq')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Toʻrt ohang va neytral ohang' })).toHaveAttribute('href', '/learn/lessons/tones');
    expect(screen.queryByRole('link', { name: /Darsni boshlash/ })).toBeNull();
  });

  it('opens a previously saved lesson when offline', async () => {
    installCaches();
    let online = true;
    mockApi({
      'GET /api/v1/lessons/pinyin-intro': () => (online ? jsonResponse(lesson) : Promise.reject(new TypeError('Failed to fetch'))),
    });
    const first = renderRoute('/learn/lessons/pinyin-intro');
    await screen.findByRole('heading', { level: 1, name: 'Pinyin va xitoycha boʻgʻin' });
    first.unmount();
    online = false;
    renderRoute('/learn/lessons/pinyin-intro');
    expect(await screen.findByText(/darsning saqlangan nusxasi koʻrsatilmoqda/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Pinyin va xitoycha boʻgʻin' })).toBeInTheDocument();
  });
});

describe('lesson player', () => {
  beforeEach(() => {
    window.scrollTo = () => undefined;
  });

  it('plays a lesson end to end: content, all exercise types, retry, skip, real score', async () => {
    const answers: Record<string, unknown> = {};
    const { calls } = mockApi(
      {
        'GET /api/v1/lessons/pinyin-intro': () => jsonResponse(lesson),
        'POST /api/v1/lessons/pinyin-intro/attempts': () => jsonResponse(attempt(), 201),
        'PUT /api/v1/lesson-attempts/att-1/position': () => new Response(null, { status: 204 }),
        'POST /api/v1/lesson-attempts/att-1/answers': (call) => {
          const { exerciseId, answer } = call.body as { exerciseId: string; answer: unknown };
          const n = Object.keys(answers).filter((k) => k.startsWith(exerciseId)).length;
          answers[`${exerciseId}#${n}`] = answer;
          const solutions: Record<string, AnswerResult['solution']> = {
            p1: { optionId: 'b' },
            p2: { pairs: { l1: 'r3', l2: 'r1', l3: 'r2' } },
            p3: { sequences: [['他', '是', '老师']], pinyin: 'Tā shì lǎoshī.' },
            a1: { optionId: 'b' },
            a2: { optionId: 'a' },
            a3: { optionId: 'b' },
            a4: { sequences: [['我', '说', '汉语']], pinyin: 'Wǒ shuō Hànyǔ.' },
          };
          const correct = exerciseId === 'p1' ? n === 1 : exerciseId !== 'a4';
          return answerFor(correct, solutions[exerciseId]!, exerciseId === 'p1' ? 'Pinyin — talaffuz yozuvi.' : undefined)(call);
        },
        'POST /api/v1/lesson-attempts/att-1/complete': () => jsonResponse(result),
      },
      { session: true },
    );
    renderRoute('/learn/lessons/pinyin-intro/play');
    const next = () => userEvent.click(screen.getByRole('button', { name: 'Davom etish' }));

    // Content sections
    expect(await screen.findByRole('heading', { name: 'Xitoy yozuvi va pinyin' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
    await next();
    expect(screen.getByRole('heading', { name: 'Bir boʻgʻin, toʻrt ohang' })).toBeInTheDocument();
    await next();

    // Multiple choice: wrong, explanation + correct answer, retry, right.
    expect(screen.getByRole('heading', { name: 'Pinyin nima?' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tekshirish' })).toBeDisabled();
    await userEvent.click(screen.getByRole('radio', { name: 'Ieroglif turi' }));
    await userEvent.click(screen.getByRole('button', { name: 'Tekshirish' }));
    expect(await screen.findByText('Notoʻgʻri')).toBeInTheDocument();
    expect(screen.getByText('Talaffuz yozuvi', { selector: 'span.font-semibold' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Yana urinib koʻrish' }));
    await userEvent.click(screen.getByRole('radio', { name: 'Talaffuz yozuvi' }));
    await userEvent.click(screen.getByRole('button', { name: 'Tekshirish' }));
    expect(await screen.findByText('Toʻgʻri!')).toBeInTheDocument();
    expect(answers['p1#0']).toEqual({ optionId: 'a' });
    expect(answers['p1#1']).toEqual({ optionId: 'b' });
    await next();

    // Matching: first left item is active; tap right items in order.
    expect(screen.getByText('3 tadan 0 tasi juftlandi')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /ona/ }));
    await userEvent.click(screen.getByRole('button', { name: /^\s*ot$/ }));
    await userEvent.click(screen.getByRole('button', { name: /soʻkmoq/ }));
    expect(screen.getByText('3 tadan 3 tasi juftlandi')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Tekshirish' }));
    await screen.findByText('Toʻgʻri!');
    expect(answers['p2#0']).toEqual({ pairs: { l1: 'r3', l2: 'r1', l3: 'r2' } });
    await next();

    // Sentence order with tiles.
    expect(screen.getByText('U — oʻqituvchi.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Qoʻshish: 他' }));
    await userEvent.click(screen.getByRole('button', { name: 'Qoʻshish: 老师' }));
    await userEvent.click(screen.getByRole('button', { name: 'Olib tashlash: 老师' }));
    await userEvent.click(screen.getByRole('button', { name: 'Qoʻshish: 是' }));
    await userEvent.click(screen.getByRole('button', { name: 'Qoʻshish: 老师' }));
    await userEvent.click(screen.getByRole('button', { name: 'Tekshirish' }));
    await screen.findByText('Toʻgʻri!');
    expect(answers['p3#0']).toEqual({ tokenIds: ['t2', 't3', 't1'] });
    await next();

    // Assessment intro
    expect(screen.getByText(/faqat bir marta javob berasiz/)).toBeInTheDocument();
    await next();

    // Pinyin recognition (assessment: no retry button)
    await userEvent.click(screen.getByRole('radio', { name: 'mǎ' }));
    await userEvent.click(screen.getByRole('button', { name: 'Tekshirish' }));
    await screen.findByText('Toʻgʻri!');
    await next();

    // Listening: jsdom has no Chinese voice → honest skip.
    expect(await screen.findByText(/xitoycha ovoz topilmadi/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /bu savolni oʻtkazib yuborish/ }));
    expect(await screen.findByText('Oʻtkazib yuborildi')).toBeInTheDocument();
    expect(answers['a2#0']).toEqual({ skipped: true });
    await next();

    // Fill in the blank
    expect(screen.getByText('Men choy ichaman.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: '茶' }));
    await userEvent.click(screen.getByRole('button', { name: 'Tekshirish' }));
    await screen.findByText('Toʻgʻri!');
    await next();

    // Translation UZ→ZH (deliberately wrong): no retry in the assessment, correct answer shown.
    await userEvent.click(screen.getByRole('button', { name: 'Qoʻshish: 我' }));
    await userEvent.click(screen.getByRole('button', { name: 'Qoʻshish: 汉语' }));
    await userEvent.click(screen.getByRole('button', { name: 'Tekshirish' }));
    expect(await screen.findByText('Notoʻgʻri')).toBeInTheDocument();
    expect(screen.getByText('我说汉语 (Wǒ shuō Hànyǔ.)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Yana urinib koʻrish' })).toBeNull();
    await next();

    // Finish → server-computed result page
    expect(screen.getByText('Yakuniy sinov: 4 ta savoldan 4 tasiga javob berildi.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Natijani olish' }));
    expect(await screen.findByRole('img', { name: '67%' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Bu safar oʻtish bali yetmadi' })).toBeInTheDocument();
    expect(screen.getByText('3 ta savoldan 2 tasi toʻgʻri')).toBeInTheDocument();
    expect(screen.getByText('Gap tuzilishi', { selector: 'li' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Darsni qayta topshirish/ })).toBeInTheDocument();

    // Position was saved on every step and the completion carried active seconds.
    const positions = calls.filter((c) => c.method === 'PUT').map((c) => (c.body as { step: number }).step);
    expect(positions.slice(0, 3)).toEqual([1, 2, 3]);
    const complete = calls.find((c) => c.url.endsWith('/complete'))!;
    expect(typeof (complete.body as { activeSeconds: number }).activeSeconds).toBe('number');
  });

  it('resumes at the saved step and does not re-ask answered assessment questions', async () => {
    mockApi(
      {
        'GET /api/v1/lessons/pinyin-intro': () => jsonResponse(lesson),
        'POST /api/v1/lessons/pinyin-intro/attempts': () =>
          jsonResponse(attempt({ resumed: true, lastStep: 6, answers: [{ exerciseId: 'a1', attempts: 1, firstCorrect: true, everCorrect: true, skipped: false }] })),
        'PUT /api/v1/lesson-attempts/att-1/position': () => new Response(null, { status: 204 }),
      },
      { session: true },
    );
    renderRoute('/learn/lessons/pinyin-intro/play');
    expect(await screen.findByText('Bu savolga javob bergansiz.')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '7');
  });

  it('explains a locked lesson instead of starting it', async () => {
    mockApi(
      {
        'GET /api/v1/lessons/tones': () => jsonResponse({ ...lesson, code: 'tones' }),
        'POST /api/v1/lessons/tones/attempts': () => jsonResponse({ code: 'LESSON_LOCKED', status: 409 }, 409),
      },
      { session: true },
    );
    renderRoute('/learn/lessons/tones/play');
    expect(await screen.findByRole('alert')).toHaveTextContent('Bu dars hali yopiq');
  });

  it('reports a lost connection while answering without losing the answer', async () => {
    mockApi(
      {
        'GET /api/v1/lessons/pinyin-intro': () => jsonResponse(lesson),
        'POST /api/v1/lessons/pinyin-intro/attempts': () => jsonResponse(attempt({ lastStep: 2 })),
        'PUT /api/v1/lesson-attempts/att-1/position': () => new Response(null, { status: 204 }),
        'POST /api/v1/lesson-attempts/att-1/answers': () => Promise.reject(new TypeError('Failed to fetch')),
      },
      { session: true },
    );
    renderRoute('/learn/lessons/pinyin-intro/play');
    await userEvent.click(await screen.findByRole('radio', { name: 'Talaffuz yozuvi' }));
    await userEvent.click(screen.getByRole('button', { name: 'Tekshirish' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Javobni tekshirish uchun internet kerak');
    expect(screen.getByRole('radio', { name: 'Talaffuz yozuvi' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('button', { name: 'Tekshirish' })).toBeEnabled();
  });
});

describe('progress dashboard', () => {
  it('shows real statistics, weak topics and recent attempts', async () => {
    mockApi({ 'GET /api/v1/progress/summary?course=zh-practical': () => jsonResponse(summary()) }, { session: true });
    renderRoute('/progress');
    expect(await screen.findByRole('heading', { name: 'Natijalarim' })).toBeInTheDocument();
    expect(screen.getByText('1')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Keyingi dars: Toʻrt ohang/ })).toBeInTheDocument();
    expect(screen.getByText('1 soat 5 daqiqa')).toBeInTheDocument();
    expect(screen.getByText('Ohanglar · 50%')).toBeInTheDocument();
    expect(screen.getByText('79%')).toBeInTheDocument();
    const recent = screen.getByRole('link', { name: /Toʻrt ohang va neytral ohang.*50%/ });
    expect(recent).toHaveAttribute('href', '/learn/results/att-2');
    expect(within(recent).getByText('3-dekabr, 2026')).toBeInTheDocument();
  });

  it('is honest when there is no activity yet', async () => {
    mockApi({ 'GET /api/v1/progress/summary?course=zh-practical': () => jsonResponse(emptySummary()) }, { session: true });
    renderRoute('/progress');
    expect(await screen.findByText(/Hali birorta dars topshirilmagan/)).toBeInTheDocument();
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
    expect(screen.queryByText('Oxirgi urinishlar')).toBeNull();
  });

  it('home page shows the next lesson and real progress', async () => {
    mockApi({ 'GET /api/v1/progress/summary?course=zh-practical': () => jsonResponse(summary()) }, { session: true });
    renderRoute('/');
    const cta = await screen.findByRole('link', { name: /Oʻrganishni davom ettirish/ });
    expect(cta).toHaveAttribute('href', '/learn/lessons/tones');
    await waitFor(() => expect(screen.getByText('12 ta darsdan 1 tasi yakunlangan · aniqlik 67%')).toBeInTheDocument());
  });
});
