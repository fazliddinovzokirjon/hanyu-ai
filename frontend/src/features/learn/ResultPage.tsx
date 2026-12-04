import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Icon } from '../../components/Icon';
import { Card, ErrorState, Spinner } from '../../components/ui';
import { uz } from '../../i18n/uz';
import type { AttemptResult } from '../../lib/types';
import { useAsync } from '../../lib/useAsync';
import { formatDuration, learnApi } from './learnApi';

export function ResultPage() {
  const { attemptId = '' } = useParams();
  const navigate = useNavigate();
  const fromPlayer = (useLocation().state as { result?: AttemptResult } | null)?.result;
  const loaded = useAsync<AttemptResult>(
    (signal) => (fromPlayer && fromPlayer.attemptId === attemptId ? Promise.resolve(fromPlayer) : learnApi.result(attemptId, signal)),
    [attemptId],
  );
  if (loaded.state.status === 'loading') return <Spinner />;
  if (loaded.state.status === 'error') return <ErrorState error={loaded.state.error} onRetry={loaded.reload} />;
  const r = loaded.state.data;

  return (
    <div className="animate-in space-y-4">
      <Card className="text-center">
        <p className="text-sm font-semibold uppercase tracking-wide text-muted">{uz.result.title} · {r.lessonTitleUz}</p>
        <div
          className={`mx-auto mt-4 flex h-32 w-32 items-center justify-center rounded-full border-8 ${r.passed ? 'border-jade' : 'border-brand'}`}
          role="img"
          aria-label={`${r.percent}%`}
        >
          <span className="text-4xl font-bold">{r.percent}%</span>
        </div>
        <h1 className="mt-4 text-2xl font-bold">{r.passed ? uz.result.passed : uz.result.failed}</h1>
        <p className="mt-1">{uz.result.score(r.score, r.maxScore)}</p>
        {!r.passed && <p className="mt-1 text-muted">{uz.result.failedHint(r.passPercent)}</p>}
        {r.firstCompletion && <p className="mt-2 font-semibold text-jade">{uz.result.firstCompletion}</p>}
        <p className="mt-2 text-sm text-muted">{uz.result.time(formatDuration(r.activeSeconds, uz.progress.duration, uz.progress.lessThanMinute))}</p>
      </Card>

      <Card>
        <h2 className="font-semibold">{uz.result.weak}</h2>
        {r.weakTopics.length === 0 ? (
          <p className="mt-1 text-muted">{uz.result.noWeak}</p>
        ) : (
          <ul className="mt-2 flex flex-wrap gap-2">
            {r.weakTopics.map((t) => <li key={t} className="rounded-full bg-brand/10 px-3 py-1 text-sm font-medium">{uz.topics[t]}</li>)}
          </ul>
        )}
        <h2 className="mt-5 font-semibold">{uz.result.review}</h2>
        <ol className="mt-2 divide-y divide-border">
          {r.exercises.map((e) => (
            <li key={e.exerciseId} className="flex items-center gap-3 py-2">
              <span className={`flex h-7 w-7 items-center justify-center rounded-full ${e.correct ? 'bg-jade/15 text-jade' : e.skipped ? 'bg-surface-2' : 'bg-brand/10 text-brand'}`}>
                <Icon name={e.correct ? 'check' : 'close'} className="h-4 w-4" />
              </span>
              <span className="flex-1">{uz.result.question(e.position)} · {uz.exercise.typeLabel[e.type]}</span>
              <span className="text-sm text-muted">{e.skipped ? uz.player.skipped : uz.topics[e.topic]}</span>
            </li>
          ))}
        </ol>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2">
        {r.passed && r.nextLesson && r.nextLesson.code !== r.lessonCode ? (
          <Link to={`/learn/lessons/${r.nextLesson.code}`} className="flex min-h-[52px] items-center justify-center rounded-xl2 bg-brand px-4 font-semibold text-brand-fg sm:col-span-2">
            {uz.result.next(r.nextLesson.titleUz)}
          </Link>
        ) : null}
        <button type="button" onClick={() => navigate(`/learn/lessons/${r.lessonCode}/play`)}
          className={`flex min-h-[52px] items-center justify-center gap-2 rounded-xl2 px-4 font-semibold ${r.passed ? 'border border-border' : 'bg-brand text-brand-fg'}`}>
          <Icon name="retry" className="h-5 w-5" /> {uz.result.retry}
        </button>
        <Link to="/progress" className="flex min-h-[52px] items-center justify-center rounded-xl2 border border-border px-4 font-semibold">
          {uz.result.progress}
        </Link>
        <Link to="/learn" className="flex min-h-[52px] items-center justify-center rounded-xl2 px-4 font-semibold text-brand sm:col-span-2">
          {uz.result.backToCourse}
        </Link>
      </div>
    </div>
  );
}
