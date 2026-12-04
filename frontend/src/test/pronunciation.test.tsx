import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { markTone } from '../features/pronunciation/tones';
import { uz } from '../i18n/uz';
import type { DrillSet, PinyinChart, ToneStats } from '../lib/types';
import { mockApi, type Call } from './fixtures';
import { jsonResponse, renderRoute } from './renderRoute';

const chart: PinyinChart = {
  initials: ['', 'b', 'm', 'zh'],
  finals: ['a', 'i', 'ü'],
  syllables: [
    { syllable: 'a', initial: '', fin: 'a', tones: [{ tone: 1, pinyin: 'ā', hanzi: '啊', glossEn: 'ah' }] },
    { syllable: 'ma', initial: 'm', fin: 'a', tones: [
      { tone: 1, pinyin: 'mā', hanzi: '妈', glossEn: 'mom', hsk3Level: 1 },
      { tone: 3, pinyin: 'mǎ', hanzi: '马', glossEn: 'horse', hsk3Level: 1 },
    ] },
    { syllable: 'zhi', initial: 'zh', fin: 'i', tones: [] },
    { syllable: 'bi', initial: 'b', fin: 'i', tones: [{ tone: 3, pinyin: 'bǐ', hanzi: '笔', glossEn: 'pen' }] },
  ],
  examples: 4,
  source: 'CC-CEDICT',
};

const drill = (type: DrillSet['type'], n = 2): DrillSet => ({
  type,
  focus: { '1': 25, '2': 25, '3': 25, '4': 25 },
  questions: Array.from({ length: n }, (_, i) => ({
    token: `tok-${i}`,
    type,
    speak: i === 0 ? '马' : '妈',
    options: type === 'TONE_ID'
      ? ['1', '2', '3', '4'].map((id) => ({ id, label: id }))
      : type === 'TONE_PAIR'
        ? ['3-3', '2-3', '1-5', '4-4'].map((id) => ({ id, label: id }))
        : [{ id: '1', label: 'mā' }, { id: '3', label: 'mǎ' }],
  })),
});

const stats = (o: Partial<ToneStats> = {}): ToneStats => {
  const acc = (answers: number, correct: number) => ({ answers, correct, ...(answers ? { percent: Math.round((100 * correct) / answers) } : {}) });
  const byPair: ToneStats['byPair'] = {};
  for (let a = 1; a <= 4; a++) for (let b = 1; b <= 5; b++) byPair[`${a}-${b}`] = acc(0, 0);
  byPair['3-3'] = acc(4, 1);
  return {
    overall: acc(24, 18),
    byType: { TONE_ID: acc(10, 8), MINIMAL_PAIR: acc(10, 9), TONE_PAIR: acc(4, 1), PINYIN_DICTATION: acc(0, 0) },
    byTone: { '1': acc(5, 5), '2': acc(5, 2), '3': acc(5, 4), '4': acc(5, 5) },
    confusion: { '1': { '1': 5 }, '2': { '2': 2, '3': 3 }, '3': { '3': 4, '2': 1 }, '4': { '4': 5 } },
    byPair,
    minimalPairs: { reached: false, percent: 90, answers: 10, required: 30, targetPercent: 80 },
    weakTones: ['2'],
    today: '2026-12-04',
    ...o,
  };
};

const spoken: { text: string; rate: number }[] = [];

function installVoices(voices: Partial<SpeechSynthesisVoice>[]) {
  spoken.length = 0;
  class Utterance {
    lang = '';
    voice: unknown = null;
    rate = 1;
    constructor(public text: string) {}
  }
  vi.stubGlobal('SpeechSynthesisUtterance', Utterance);
  Object.defineProperty(window, 'speechSynthesis', {
    configurable: true,
    value: {
      getVoices: () => voices,
      speak: (u: Utterance) => spoken.push({ text: u.text, rate: u.rate }),
      cancel: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    },
  });
}

const zhVoice = { name: 'Tingting', lang: 'zh-CN', voiceURI: 'tingting' };
const twVoice = { name: 'Meijia', lang: 'zh-TW', voiceURI: 'meijia' };

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  // @ts-expect-error jsdom stub cleanup
  delete window.speechSynthesis;
  vi.unstubAllGlobals();
});

describe('tone marks', () => {
  it('places marks like the server', () => {
    expect(markTone('ma', 1)).toBe('mā');
    expect(markTone('hao', 3)).toBe('hǎo');
    expect(markTone('dou', 4)).toBe('dòu');
    expect(markTone('liu', 2)).toBe('liú');
    expect(markTone('gui', 4)).toBe('guì');
    expect(markTone('lü', 3)).toBe('lǚ');
    expect(markTone('zhi', 1)).toBe('zhī');
  });
});

describe('pinyin chart', () => {
  it('is public, shows the grid and plays a verified example for each tone', async () => {
    installVoices([zhVoice]);
    mockApi({ 'GET /api/v1/pinyin/chart': () => jsonResponse(chart) });
    renderRoute('/practice/pinyin');
    const table = await screen.findByRole('table', { name: uz.pron.chartTitle });
    expect(within(table).getByRole('columnheader', { name: 'zh' })).toBeInTheDocument();
    expect(within(table).getByRole('rowheader', { name: 'i' })).toBeInTheDocument();

    await userEvent.click(within(table).getByRole('button', { name: 'ma' }));
    expect(screen.getByRole('heading', { name: uz.pron.selected('ma') })).toBeInTheDocument();
    expect(screen.getByText('妈')).toBeInTheDocument();
    expect(screen.getByText('horse')).toBeInTheDocument();
    // tones without a verified example get a mark but no fake audio
    expect(screen.getByText('má')).toBeInTheDocument();
    expect(screen.getAllByText(uz.pron.noExample)).toHaveLength(2);

    await userEvent.click(screen.getByRole('button', { name: `${uz.pron.playSlow}: mǎ` }));
    expect(spoken.at(-1)).toEqual({ text: '马', rate: 0.6 });
  });

  it('filters syllables and says when the device has no Chinese voice', async () => {
    installVoices([{ name: 'Alex', lang: 'en-US', voiceURI: 'alex' }]);
    mockApi({ 'GET /api/v1/pinyin/chart': () => jsonResponse(chart) });
    renderRoute('/practice/pinyin');
    expect(await screen.findByRole('alert')).toHaveTextContent(uz.pron.noVoice);
    await userEvent.type(screen.getByRole('searchbox'), 'zh');
    const table = screen.getByRole('table');
    expect(within(table).getByRole('button', { name: 'zhi' })).toBeInTheDocument();
    expect(within(table).queryByRole('button', { name: 'ma' })).not.toBeInTheDocument();
  });

  it('lets the learner pick a voice and remembers it on this device', async () => {
    installVoices([zhVoice, twVoice]);
    mockApi({ 'GET /api/v1/pinyin/chart': () => jsonResponse(chart) });
    renderRoute('/practice/pinyin');
    const select = await screen.findByRole('combobox', { name: new RegExp(uz.pron.voiceTitle) });
    await userEvent.selectOptions(select, 'meijia');
    expect(window.localStorage.getItem('hanyu.voice')).toBe('meijia');
    await userEvent.click(within(screen.getByRole('table')).getByRole('button', { name: 'bi' }));
    await userEvent.click(screen.getByRole('button', { name: `${uz.pron.playNormal}: bǐ` }));
    expect(spoken.at(-1)).toEqual({ text: '笔', rate: 1 });
  });
});

describe('tone trainer', () => {
  it('plays the item, grades on the server and summarises the set', async () => {
    installVoices([zhVoice]);
    const answers: Call[] = [];
    mockApi(
      {
        'GET /api/v1/tones/drill?type=TONE_ID&count=10': () => jsonResponse(drill('TONE_ID')),
        'POST /api/v1/tones/answers': (call) => {
          answers.push(call);
          const b = call.body as { token: string; choice: string };
          const expected = b.token === 'tok-0' ? '3' : '1';
          return jsonResponse({ correct: b.choice === expected, expected, expectedLabel: expected, chosen: b.choice,
            hanzi: b.token === 'tok-0' ? '马' : '妈', pinyin: b.token === 'tok-0' ? 'mǎ' : 'mā', glossEn: 'x' });
        },
      },
      { session: true },
    );
    renderRoute('/practice/tones');
    await userEvent.click(await screen.findByRole('button', { name: new RegExp(uz.pron.types.TONE_ID!.title) }));
    expect(await screen.findByText(uz.pron.question(1, 2))).toBeInTheDocument();
    await waitFor(() => expect(spoken.at(-1)?.text).toBe('马'));
    // the hanzi is only spoken, never shown before answering
    expect(screen.queryByText('马')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: uz.pron.playSlow }));
    expect(spoken.at(-1)).toEqual({ text: '马', rate: 0.55 });

    await userEvent.click(screen.getByRole('button', { name: /^2-ton/ }));
    expect(await screen.findByText(uz.pron.wrong(uz.pron.tone(3)))).toBeInTheDocument();
    expect(screen.getByText('马')).toBeInTheDocument();
    expect((answers[0]!.body as { choice: string }).choice).toBe('2');
    // cannot answer twice
    expect(screen.getByRole('button', { name: /^3-ton/ })).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: new RegExp(uz.pron.next) }));
    await userEvent.click(await screen.findByRole('button', { name: /^1-ton/ }));
    expect(await screen.findByText(uz.pron.correct)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: new RegExp(uz.pron.finish) }));
    expect(screen.getByText(uz.pron.summary(1, 2))).toBeInTheDocument();
    expect(answers).toHaveLength(2);
  });

  it('explains the 3+3 tone change on tone-pair items', async () => {
    installVoices([zhVoice]);
    mockApi(
      {
        'GET /api/v1/tones/drill?type=TONE_PAIR&count=10': () => jsonResponse(drill('TONE_PAIR', 1)),
        'POST /api/v1/tones/answers': () => jsonResponse({ correct: true, expected: '3-3', expectedLabel: '3-3', chosen: '3-3',
          hanzi: '可以', pinyin: 'kě yǐ', glossEn: 'can', note: 'THIRD_TONE_SANDHI' }),
      },
      { session: true },
    );
    renderRoute('/practice/tones');
    await userEvent.click(await screen.findByRole('button', { name: new RegExp(uz.pron.types.TONE_PAIR!.title) }));
    expect(await screen.findByRole('button', { name: '1 + neytral' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '3 + 3' }));
    expect(await screen.findByText(uz.pron.sandhi)).toBeInTheDocument();
  });

  it('does not start listening drills without a Chinese voice', async () => {
    installVoices([{ name: 'Alex', lang: 'en-US', voiceURI: 'alex' }]);
    mockApi({}, { session: true });
    renderRoute('/practice/tones');
    expect(await screen.findByText(uz.pron.noVoiceTrainer)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: new RegExp(uz.pron.types.TONE_ID!.title) })).not.toBeInTheDocument();
  });

  it('shows an expired item honestly', async () => {
    installVoices([zhVoice]);
    mockApi(
      {
        'GET /api/v1/tones/drill?type=MINIMAL_PAIR&count=10': () => jsonResponse(drill('MINIMAL_PAIR', 1)),
        'POST /api/v1/tones/answers': () => jsonResponse({ status: 400, code: 'DRILL_ITEM_EXPIRED', title: 'Bad Request' }, 400),
      },
      { session: true },
    );
    renderRoute('/practice/tones');
    await userEvent.click(await screen.findByRole('button', { name: new RegExp(uz.pron.types.MINIMAL_PAIR!.title) }));
    await userEvent.click(await screen.findByRole('button', { name: 'mǎ' }));
    expect(await screen.findByText(uz.errors.DRILL_ITEM_EXPIRED)).toBeInTheDocument();
  });
});

describe('tone statistics', () => {
  it('shows accuracy per tone, confusion, pairs and the milestone', async () => {
    mockApi({ 'GET /api/v1/tones/stats': () => jsonResponse(stats()) }, { session: true });
    renderRoute('/practice/tones/stats');
    expect(await screen.findByText('75%')).toBeInTheDocument();
    expect(screen.getByText(uz.pron.weak('2-ton'))).toBeInTheDocument();
    expect(screen.getByText(uz.pron.milestoneProgress(90, 10, 30))).toBeInTheDocument();
    const confusion = screen.getByRole('table', { name: uz.pron.confusion });
    const row2 = within(confusion).getByRole('row', { name: /2-ton/ });
    expect(within(row2).getAllByRole('cell').map((c) => c.textContent)).toEqual(['0', '2', '3', '0']);
    const pairs = screen.getByRole('list', { name: uz.pron.pairs });
    expect(within(pairs).getAllByRole('listitem')).toHaveLength(20);
    expect(within(pairs).getByTitle('3 + 3: 25%')).toBeInTheDocument();
  });

  it('celebrates the milestone and handles a new learner', async () => {
    mockApi({ 'GET /api/v1/tones/stats': () => jsonResponse(stats({ minimalPairs: { reached: true, percent: 86, answers: 50, required: 30, targetPercent: 80 } })) }, { session: true });
    renderRoute('/practice/tones/stats');
    expect(await screen.findByText(uz.pron.milestoneReached)).toBeInTheDocument();
  });

  it('points a new learner to the trainer', async () => {
    mockApi({ 'GET /api/v1/tones/stats': () => jsonResponse(stats({ overall: { answers: 0, correct: 0 } })) }, { session: true });
    renderRoute('/practice/tones/stats');
    expect(await screen.findByText(uz.pron.noAnswers)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: uz.pron.trainer })).toHaveAttribute('href', '/practice/tones');
  });
});
