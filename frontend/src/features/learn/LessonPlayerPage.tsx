import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Icon } from '../../components/Icon';
import { ErrorState, Spinner } from '../../components/ui';
import { errorMessage, uz } from '../../i18n/uz';
import { ApiError } from '../../lib/api';
import type { Answer, AnswerResult, AttemptState, Exercise, LessonDetail, Section } from '../../lib/types';
import { useAsync } from '../../lib/useAsync';
import { useCurrentUser } from '../auth/AuthContext';
import { SectionView } from './content';
import { ExerciseInput, correctAnswerText } from './exercises/ExerciseInput';
import { learnApi } from './learnApi';

type Step =
  | { kind: 'section'; section: Section }
  | { kind: 'exercise'; exercise: Exercise }
  | { kind: 'assessment-intro' }
  | { kind: 'finish' };

export function buildSteps(lesson: LessonDetail): Step[] {
  return [
    ...lesson.sections.map((section) => ({ kind: 'section' as const, section })),
    ...lesson.practice.map((exercise) => ({ kind: 'exercise' as const, exercise })),
    { kind: 'assessment-intro' as const },
    ...lesson.assessment.map((exercise) => ({ kind: 'exercise' as const, exercise })),
    { kind: 'finish' as const },
  ];
}

/** Seconds the page was visible; never more than real time. */
function useActiveSeconds() {
  const seconds = useRef(0);
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') seconds.current += 1;
    }, 1000);
    return () => clearInterval(t);
  }, []);
  return seconds;
}

interface Answered {
  correct: boolean;
  skipped: boolean;
}

export function LessonPlayerPage() {
  const { code = '' } = useParams();
  const navigate = useNavigate();
  const user = useCurrentUser();
  const lesson = useAsync((signal) => learnApi.lesson(code, signal), [code]);
  const [attempt, setAttempt] = useState<AttemptState | null>(null);
  const [startError, setStartError] = useState<unknown>(null);
  const [step, setStep] = useState(0);
  const [answered, setAnswered] = useState<Map<string, Answered>>(new Map());
  const active = useActiveSeconds();
  const stepRef = useRef(0);

  const start = useCallback(() => {
    setStartError(null);
    learnApi.start(code).then(
      (a) => {
        setAttempt(a);
        active.current = Math.max(active.current, a.activeSeconds);
        setAnswered(new Map(a.answers.map((x) => [x.exerciseId, { correct: x.firstCorrect, skipped: x.skipped }])));
      },
      setStartError,
    );
  }, [code, active]);

  useEffect(start, [start]);

  const data = lesson.state.status === 'success' ? lesson.state.data.data : null;
  const steps = useMemo(() => (data ? buildSteps(data) : []), [data]);

  // Resume where the learner stopped.
  useEffect(() => {
    if (attempt && steps.length) {
      const s = Math.min(attempt.lastStep, steps.length - 1);
      setStep(s);
      stepRef.current = s;
    }
  }, [attempt, steps.length]);

  // Save position (and active time) when leaving the page.
  useEffect(() => {
    return () => {
      if (attempt) learnApi.position(attempt.attemptId, stepRef.current, active.current).catch(() => undefined);
    };
  }, [attempt, active]);

  const goTo = (n: number) => {
    setStep(n);
    stepRef.current = n;
    window.scrollTo?.({ top: 0 });
    if (attempt) learnApi.position(attempt.attemptId, n, active.current).catch(() => undefined);
  };

  if (lesson.state.status === 'error') return <ErrorState error={lesson.state.error} onRetry={lesson.reload} />;
  if (startError) {
    const locked = startError instanceof ApiError && startError.code === 'LESSON_LOCKED';
    return (
      <div className="space-y-3">
        <ErrorState error={startError} onRetry={locked ? undefined : start} />
        <Link to={`/learn/lessons/${code}`} className="inline-flex min-h-[44px] items-center font-semibold text-brand">
          {uz.player.back}
        </Link>
      </div>
    );
  }
  if (!data || !attempt) return <Spinner />;

  const current: Step = steps[Math.min(step, steps.length - 1)]!;
  const currentExercise = current.kind === 'exercise' ? current.exercise : null;
  const assessmentIds = data.assessment.map((e) => e.id);
  const answeredAssessment = assessmentIds.filter((id) => answered.has(id)).length;
  const part =
    current.kind === 'section' ? uz.player.learnPart
      : currentExercise?.part === 'PRACTICE' ? uz.player.practicePart
        : uz.player.assessmentPart;

  return (
    <div className="animate-in">
      <header className="sticky top-0 z-20 -mx-4 mb-4 bg-bg/95 px-4 pb-3 pt-2 backdrop-blur">
        <div className="flex items-center gap-3">
          <Link to={`/learn/lessons/${code}`} aria-label={uz.player.close}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-surface-2">
            <Icon name="close" className="h-6 w-6" />
          </Link>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{data.titleUz} · <span className="text-muted">{part}</span></p>
            <div
              className="mt-1 h-2 overflow-hidden rounded-full bg-surface-2"
              role="progressbar"
              aria-valuemin={1}
              aria-valuemax={steps.length}
              aria-valuenow={step + 1}
              aria-label={uz.player.progress(step + 1, steps.length)}
            >
              <div className="h-full bg-brand transition-all" style={{ width: `${(100 * (step + 1)) / steps.length}%` }} />
            </div>
          </div>
        </div>
      </header>

      {current.kind === 'section' && (
        <div>
          <SectionView section={current.section} />
          <Nav onBack={step > 0 ? () => goTo(step - 1) : undefined} onNext={() => goTo(step + 1)} />
        </div>
      )}

      {current.kind === 'assessment-intro' && (
        <div className="rounded-xl2 border border-border bg-surface p-5">
          <h2 className="text-xl font-bold">{uz.player.assessmentPart}</h2>
          <p className="mt-2 leading-relaxed">{uz.player.assessmentIntro}</p>
          <p className="mt-2 text-sm text-muted">{uz.lesson.passMark(data.passPercent)}</p>
          <Nav onBack={() => goTo(step - 1)} onNext={() => goTo(step + 1)} />
        </div>
      )}

      {currentExercise && (
        <ExerciseStep
          key={currentExercise.id}
          exercise={currentExercise}
          attemptId={attempt.attemptId}
          prior={answered.get(currentExercise.id)}
          slowRate={Math.min(user.settings.audioSpeed, 0.75)}
          onResult={(r) =>
            setAnswered((m) => (m.has(r.exerciseId) && currentExercise.part === 'ASSESSMENT' ? m
              : new Map(m).set(r.exerciseId, { correct: r.correct, skipped: r.skipped })))
          }
          onNext={() => goTo(step + 1)}
        />
      )}

      {current.kind === 'finish' && (
        <Finish
          answered={answeredAssessment}
          total={assessmentIds.length}
          onGoToMissing={() => {
            const firstMissing = steps.findIndex((s) => s.kind === 'exercise' && s.exercise.part === 'ASSESSMENT' && !answered.has(s.exercise.id));
            if (firstMissing >= 0) goTo(firstMissing);
          }}
          onSubmit={async () => {
            const result = await learnApi.complete(attempt.attemptId, active.current);
            navigate(`/learn/results/${result.attemptId}`, { state: { result }, replace: true });
          }}
        />
      )}
    </div>
  );
}

function Nav({ onBack, onNext, nextLabel = uz.player.next }: { onBack?: () => void; onNext: () => void; nextLabel?: string }) {
  return (
    <div className="mt-6 flex gap-3">
      {onBack && (
        <button type="button" onClick={onBack} className="min-h-[52px] rounded-xl2 border border-border px-5 font-semibold">
          {uz.player.back}
        </button>
      )}
      <button type="button" onClick={onNext} className="min-h-[52px] flex-1 rounded-xl2 bg-brand px-5 font-semibold text-brand-fg">
        {nextLabel}
      </button>
    </div>
  );
}

function ExerciseStep({
  exercise, attemptId, prior, slowRate, onResult, onNext,
}: {
  exercise: Exercise;
  attemptId: string;
  prior?: Answered;
  slowRate: number;
  onResult: (r: AnswerResult) => void;
  onNext: () => void;
}) {
  const [draft, setDraft] = useState<Answer | null>(null);
  const [result, setResult] = useState<AnswerResult | null>(null);
  const [tryNo, setTryNo] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const assessment = exercise.part === 'ASSESSMENT';

  const submit = async (answer: Answer) => {
    setBusy(true);
    setError(null);
    try {
      const r = await learnApi.answer(attemptId, exercise.id, answer);
      setResult(r);
      onResult(r);
    } catch (e) {
      const code = e instanceof ApiError ? e.code : undefined;
      setError(code === 'NETWORK' || code === 'TIMEOUT' ? uz.player.networkAnswer : errorMessage(code));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">
        {uz.exercise.typeLabel[exercise.type]} · {uz.topics[exercise.topic]}
      </p>
      <h2 className="mb-4 text-xl font-semibold">{exercise.prompt.questionUz}</h2>

      {assessment && prior && !result ? (
        <div>
          <p role="status" className="rounded-xl2 bg-surface-2 p-4">{uz.player.alreadyAnswered}</p>
          <Nav onNext={onNext} />
        </div>
      ) : (
        <>
          <ExerciseInput
            key={`${exercise.id}-${tryNo}`}
            exercise={exercise}
            onChange={setDraft}
            solution={result?.solution}
            onSkip={() => void submit({ skipped: true })}
            slowRate={slowRate}
          />
          {error && <p role="alert" className="mt-4 rounded-xl2 border border-brand/40 bg-brand/5 p-3">{error}</p>}
          {result && <Feedback exercise={exercise} result={result} />}
          {!result ? (
            <button
              type="button"
              disabled={!draft || busy}
              onClick={() => draft && void submit(draft)}
              className="mt-6 min-h-[52px] w-full rounded-xl2 bg-brand px-5 font-semibold text-brand-fg disabled:opacity-40"
            >
              {busy ? uz.player.saving : uz.player.check}
            </button>
          ) : (
            <div className="mt-6 flex gap-3">
              {!assessment && !result.correct && !result.skipped && (
                <button
                  type="button"
                  onClick={() => {
                    setResult(null);
                    setDraft(null);
                    setTryNo((n) => n + 1);
                  }}
                  className="min-h-[52px] rounded-xl2 border border-border px-5 font-semibold"
                >
                  {uz.player.tryAgain}
                </button>
              )}
              <button type="button" onClick={onNext} className="min-h-[52px] flex-1 rounded-xl2 bg-brand px-5 font-semibold text-brand-fg">
                {uz.player.next}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Feedback({ exercise, result }: { exercise: Exercise; result: AnswerResult }) {
  const tone = result.correct ? 'border-jade bg-jade/10' : result.skipped ? 'border-border bg-surface-2' : 'border-brand bg-brand/5';
  return (
    <div role="status" aria-live="polite" className={`mt-4 rounded-xl2 border-2 p-4 ${tone}`}>
      <p className="flex items-center gap-2 text-lg font-bold">
        <Icon name={result.correct ? 'check' : 'close'} className="h-5 w-5" />
        {result.correct ? uz.player.correct : result.skipped ? uz.player.skipped : uz.player.incorrect}
      </p>
      {!result.correct && !result.skipped && (
        <p className="mt-1">
          {uz.player.correctAnswer}{' '}
          <span lang="zh-CN" className="font-semibold">{correctAnswerText(exercise, result.solution)}</span>
        </p>
      )}
      {result.explanationUz && <p className="mt-2 text-sm">{result.explanationUz}</p>}
    </div>
  );
}

function Finish({ answered, total, onSubmit, onGoToMissing }: {
  answered: number;
  total: number;
  onSubmit: () => Promise<void>;
  onGoToMissing: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const complete = answered === total;
  return (
    <div className="rounded-xl2 border border-border bg-surface p-5">
      <h2 className="text-xl font-bold">{uz.player.finishTitle}</h2>
      <p className="mt-2">{uz.player.finishText(answered, total)}</p>
      {!complete && (
        <>
          <p className="mt-2 text-sm text-muted">{uz.player.finishMissing}</p>
          <button type="button" onClick={onGoToMissing} className="mt-4 min-h-[52px] w-full rounded-xl2 border border-border font-semibold">
            {uz.player.goToFirstMissing}
          </button>
        </>
      )}
      {error != null && <div className="mt-4"><ErrorState error={error} /></div>}
      <button
        type="button"
        disabled={!complete || busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await onSubmit();
          } catch (e) {
            setError(e);
            setBusy(false);
          }
        }}
        className="mt-4 min-h-[52px] w-full rounded-xl2 bg-brand font-semibold text-brand-fg disabled:opacity-40"
      >
        {busy ? uz.player.saving : uz.player.submit}
      </button>
    </div>
  );
}
