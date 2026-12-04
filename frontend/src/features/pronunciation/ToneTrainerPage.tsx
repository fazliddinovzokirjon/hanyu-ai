import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../../components/Icon';
import { speak, useChineseVoice } from '../../components/SpeakButton';
import { Card, ErrorState, PageHeader, Spinner } from '../../components/ui';
import { uz } from '../../i18n/uz';
import { ApiError } from '../../lib/api';
import type { DrillAnswer, DrillQuestion, DrillSet, DrillType } from '../../lib/types';
import { pronunciationApi, TONE_SYMBOL } from './pronunciationApi';
import { VoicePicker } from './VoicePicker';

const TYPES: DrillType[] = ['TONE_ID', 'MINIMAL_PAIR', 'TONE_PAIR', 'PINYIN_DICTATION'];

type Phase =
  | { kind: 'choose' }
  | { kind: 'loading'; type: DrillType }
  | { kind: 'error'; type: DrillType; error: unknown }
  | { kind: 'drill'; set: DrillSet; index: number; results: boolean[] }
  | { kind: 'summary'; set: DrillSet; results: boolean[] };

/** Listening drills: hear a syllable or word with the device voice, pick the tone / pinyin, graded by the server. */
export function ToneTrainerPage() {
  const voice = useChineseVoice();
  const [phase, setPhase] = useState<Phase>({ kind: 'choose' });

  const start = useCallback((type: DrillType) => {
    setPhase({ kind: 'loading', type });
    pronunciationApi.drill(type, 10).then(
      (set) => setPhase({ kind: 'drill', set, index: 0, results: [] }),
      (error) => setPhase({ kind: 'error', type, error }),
    );
  }, []);

  return (
    <div className="animate-in space-y-4">
      <PageHeader title={uz.pron.trainerTitle} subtitle={uz.pron.trainerSubtitle} />
      {voice === undefined && <Spinner label={uz.pron.loadingVoice} />}
      {voice === null && (
        <Card>
          <p role="alert" className="text-sm">{uz.pron.noVoiceTrainer}</p>
          <div className="mt-3">
            <VoicePicker />
          </div>
          <Link to="/practice/pinyin" className="mt-3 inline-flex min-h-[44px] items-center font-semibold text-brand">
            {uz.pron.chart}
          </Link>
        </Card>
      )}
      {voice && phase.kind === 'choose' && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            {TYPES.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => start(t)}
                className="flex min-h-[88px] items-center justify-between gap-3 rounded-xl2 border border-border bg-surface p-4 text-left transition hover:border-brand"
              >
                <span>
                  <span className="block font-semibold">{uz.pron.types[t]!.title}</span>
                  <span className="block text-sm text-muted">{uz.pron.types[t]!.hint}</span>
                </span>
                <Icon name="play" className="h-6 w-6 shrink-0 text-brand" />
              </button>
            ))}
          </div>
          <Card>
            <VoicePicker />
          </Card>
          <Link to="/practice/tones/stats" className="inline-flex min-h-[44px] items-center gap-2 font-semibold text-brand">
            <Icon name="chart" className="h-5 w-5" /> {uz.pron.statsLink}
          </Link>
        </>
      )}
      {voice && phase.kind === 'loading' && <Spinner />}
      {voice && phase.kind === 'error' && <ErrorState error={phase.error} onRetry={() => start(phase.type)} />}
      {voice && phase.kind === 'drill' && (
        <QuestionView
          key={phase.set.questions[phase.index]!.token}
          voice={voice}
          set={phase.set}
          index={phase.index}
          onDone={(correct) => {
            const results = [...phase.results, correct];
            if (phase.index + 1 >= phase.set.questions.length) setPhase({ kind: 'summary', set: phase.set, results });
            else setPhase({ kind: 'drill', set: phase.set, index: phase.index + 1, results });
          }}
        />
      )}
      {phase.kind === 'summary' && (
        <Card>
          <h2 className="text-xl font-bold">{uz.pron.summaryTitle}</h2>
          <p className="mt-2 text-3xl font-bold" role="status">
            {uz.pron.summary(phase.results.filter(Boolean).length, phase.results.length)}
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <button type="button" onClick={() => start(phase.set.type)} className="min-h-[48px] rounded-xl2 bg-brand px-4 font-semibold text-brand-fg">
              {uz.pron.again}
            </button>
            <button type="button" onClick={() => setPhase({ kind: 'choose' })} className="min-h-[48px] rounded-xl2 border border-border px-4 font-semibold">
              {uz.pron.otherDrill}
            </button>
            <Link to="/practice/tones/stats" className="flex min-h-[48px] items-center justify-center rounded-xl2 border border-border px-4 font-semibold">
              {uz.pron.statsLink}
            </Link>
          </div>
        </Card>
      )}
    </div>
  );
}

export function optionLabel(type: DrillType, option: { id: string; label: string }): string {
  if (type === 'TONE_ID') return `${uz.pron.tone(Number(option.id))} ${TONE_SYMBOL[option.id] ?? ''}`;
  if (type === 'TONE_PAIR') return uz.pron.pairLabel(option.id);
  return option.label;
}

function QuestionView({ voice, set, index, onDone }: { voice: SpeechSynthesisVoice; set: DrillSet; index: number; onDone: (correct: boolean) => void }) {
  const q: DrillQuestion = set.questions[index]!;
  const shownAt = useRef(Date.now());
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<DrillAnswer | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    speak(voice, q.speak, 0.9);
  }, [voice, q.speak]);

  const choose = async (id: string) => {
    if (busy || result) return;
    setBusy(true);
    setError(null);
    try {
      setResult(await pronunciationApi.answer(q.token, id, Math.min(600_000, Date.now() - shownAt.current)));
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const prompt = set.type === 'TONE_PAIR' ? uz.pron.whichPair : set.type === 'TONE_ID' ? uz.pron.whichTone : uz.pron.whichPinyin;
  const answered = result != null || (error instanceof ApiError && error.code === 'ALREADY_ANSWERED');

  return (
    <Card>
      <div className="flex items-center justify-between text-sm text-muted">
        <span>{uz.pron.question(index + 1, set.questions.length)}</span>
        <span>{uz.pron.types[set.type]!.title}</span>
      </div>
      <div className="mt-4 flex items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => speak(voice, q.speak, 0.9)}
          aria-label={uz.pron.listen}
          className="flex h-20 w-20 items-center justify-center rounded-full bg-brand text-brand-fg"
        >
          <Icon name="speaker" className="h-9 w-9" />
        </button>
        <button
          type="button"
          onClick={() => speak(voice, q.speak, 0.55)}
          aria-label={uz.pron.playSlow}
          className="flex h-14 min-w-14 items-center justify-center gap-1 rounded-full border border-border px-4"
        >
          <Icon name="speaker" className="h-5 w-5" /> 0.5×
        </button>
      </div>
      <h2 className="mt-4 text-center text-lg font-semibold">{prompt}</h2>
      <div role="group" aria-label={prompt} className="mt-3 grid grid-cols-2 gap-3">
        {q.options.map((o) => {
          const isExpected = result?.expected === o.id;
          const isChosen = result?.chosen === o.id;
          return (
            <button
              key={o.id}
              type="button"
              disabled={busy || answered}
              onClick={() => choose(o.id)}
              className={`min-h-[56px] rounded-xl2 border px-3 text-lg font-semibold transition disabled:cursor-default
                ${isExpected ? 'border-jade bg-jade/15' : isChosen ? 'border-warn bg-warn/15' : 'border-border bg-surface hover:border-brand'}`}
            >
              {optionLabel(set.type, o)}
            </button>
          );
        })}
      </div>
      {error != null && !answered && (
        <div className="mt-3">
          <ErrorState error={error} />
        </div>
      )}
      {result && (
        <div className="mt-4 space-y-2" role="status">
          <p className={`font-semibold ${result.correct ? 'text-jade' : 'text-warn'}`}>
            {result.correct ? uz.pron.correct : uz.pron.wrong(set.type === 'TONE_PAIR' ? uz.pron.pairLabel(result.expected) : set.type === 'TONE_ID' ? uz.pron.tone(Number(result.expected)) : result.expectedLabel)}
          </p>
          {result.hanzi && (
            <p>
              <span lang="zh-CN" className="font-han text-3xl">{result.hanzi}</span>
              <span className="ml-3 text-xl">{result.pinyin}</span>
              {result.glossEn && <span className="ml-2 text-sm text-muted">{result.glossEn}</span>}
            </p>
          )}
          {result.note === 'THIRD_TONE_SANDHI' && <p className="rounded-xl2 bg-brand/10 p-3 text-sm">{uz.pron.sandhi}</p>}
        </div>
      )}
      {(result || answered) && (
        <button
          type="button"
          onClick={() => onDone(result?.correct ?? false)}
          className="mt-4 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl2 bg-brand font-semibold text-brand-fg"
          autoFocus
        >
          {index + 1 >= set.questions.length ? uz.pron.finish : uz.pron.next}
          <Icon name="chevron" className="h-5 w-5" />
        </button>
      )}
    </Card>
  );
}
