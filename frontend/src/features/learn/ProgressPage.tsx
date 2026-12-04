import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Card, ErrorState, PageHeader, Spinner } from '../../components/ui';
import { uz } from '../../i18n/uz';
import { useAsync } from '../../lib/useAsync';
import { formatDateUz } from '../../lib/validation';
import { formatDuration, learnApi } from './learnApi';

/** Progress dashboard — every number comes from the user's stored attempts. */
export function ProgressPage() {
  const { state, reload } = useAsync((signal) => learnApi.summary(signal));
  if (state.status === 'loading') return <Spinner />;
  if (state.status === 'error') return <ErrorState error={state.error} onRetry={reload} />;
  const s = state.data;
  const none = uz.progress.noData;
  const pct = (v?: number) => (v == null ? none : `${v}%`);

  return (
    <div className="animate-in space-y-4">
      <PageHeader title={uz.progress.title} subtitle={uz.progress.subtitle} />
      {s.completedAttempts === 0 && s.totalAnswers === 0 && (
        <p className="rounded-xl2 border border-border bg-surface p-4">{uz.progress.empty}</p>
      )}

      <Card>
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-semibold">{uz.progress.lessons}</h2>
          <p className="text-2xl font-bold">{s.completedLessons}<span className="text-base text-muted"> / {s.totalLessons}</span></p>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
          <div className="h-full bg-jade" style={{ width: `${(100 * s.completedLessons) / Math.max(1, s.totalLessons)}%` }} />
        </div>
        {s.currentStage && <p className="mt-3 text-sm">{uz.progress.stage}: <strong>{s.currentStage.position}. {s.currentStage.titleUz}</strong></p>}
        {s.nextLesson ? (
          <Link to={`/learn/lessons/${s.nextLesson.code}`} className="mt-4 flex min-h-[48px] items-center justify-center rounded-xl2 bg-brand px-4 font-semibold text-brand-fg">
            {uz.progress.next}: {s.nextLesson.titleUz}
          </Link>
        ) : (
          <p className="mt-3 font-semibold text-jade">{uz.progress.allDone}</p>
        )}
        {s.reviewLesson && (
          <Link to={`/learn/lessons/${s.reviewLesson.code}`} className="mt-2 flex min-h-[44px] items-center justify-center text-sm font-semibold text-brand">
            {uz.progress.review}: {s.reviewLesson.titleUz}
          </Link>
        )}
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <h2 className="font-semibold">{uz.progress.scores}</h2>
          <dl className="mt-3 grid grid-cols-2 gap-3">
            <Stat label={uz.progress.average} value={pct(s.averageScorePercent)} />
            <Stat label={uz.progress.best} value={pct(s.bestScorePercent)} />
          </dl>
          <p className="mt-2 text-sm text-muted">{uz.progress.attempts(s.completedAttempts)}</p>
        </Card>
        <Card>
          <h2 className="font-semibold">{uz.progress.answers}</h2>
          <dl className="mt-3 grid grid-cols-3 gap-3">
            <Stat label={uz.progress.correct} value={s.correctAnswers} />
            <Stat label={uz.progress.incorrect} value={s.incorrectAnswers} />
            <Stat label={uz.progress.accuracy} value={pct(s.accuracyPercent)} />
          </dl>
        </Card>
        <Card>
          <h2 className="font-semibold">{uz.progress.time}</h2>
          <p className="mt-3 text-2xl font-bold">{formatDuration(s.learningSeconds, uz.progress.duration, uz.progress.lessThanMinute)}</p>
        </Card>
        <Card>
          <h2 className="font-semibold">{uz.progress.vocabulary}</h2>
          <dl className="mt-3 grid grid-cols-2 gap-3">
            <Stat label={uz.progress.practiced} value={s.vocabulary.practiced} />
            <Stat label={uz.progress.retention} value={pct(s.vocabulary.retentionPercent)} />
            <Stat label={uz.progress.retained} value={s.vocabulary.retained} />
            <Stat label={uz.progress.mastered} value={s.vocabulary.mastered} />
          </dl>
        </Card>
      </div>

      <Card>
        <h2 className="font-semibold">{uz.progress.weakTopics}</h2>
        {s.weakTopics.length === 0 ? (
          <p className="mt-1 text-sm text-muted">{uz.progress.noWeakTopics}</p>
        ) : (
          <ul className="mt-2 flex flex-wrap gap-2">
            {s.weakTopics.map((t) => (
              <li key={t.topic} className="rounded-full bg-brand/10 px-3 py-1 text-sm font-medium">
                {uz.topics[t.topic]} · {t.accuracyPercent}%
              </li>
            ))}
          </ul>
        )}
        {s.topics.length > 0 && (
          <>
            <h3 className="mt-5 text-sm font-semibold">{uz.progress.topics}</h3>
            <ul className="mt-2 space-y-2">
              {s.topics.map((t) => (
                <li key={t.topic}>
                  <div className="flex justify-between text-sm">
                    <span>{uz.topics[t.topic]}</span>
                    <span className="text-muted">{t.correct}/{t.answers} · {t.accuracyPercent}%</span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
                    <div className={`h-full ${t.weak ? 'bg-brand' : 'bg-jade'}`} style={{ width: `${t.accuracyPercent}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      {s.recentAttempts.length > 0 && (
        <Card>
          <h2 className="font-semibold">{uz.progress.recent}</h2>
          <ul className="mt-2 divide-y divide-border">
            {s.recentAttempts.map((a) => (
              <li key={a.attemptId}>
                <Link to={`/learn/results/${a.attemptId}`} className="flex min-h-[52px] items-center justify-between gap-3 py-2">
                  <span>
                    <span className="block font-medium">{a.lessonTitleUz}</span>
                    <span className="block text-sm text-muted">{formatDateUz(a.completedAt)}</span>
                  </span>
                  <span className={`font-bold ${a.passed ? 'text-jade' : 'text-brand'}`}>{a.percent}%</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="text-xl font-bold">{value}</dd>
    </div>
  );
}
