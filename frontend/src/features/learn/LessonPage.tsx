import { Link, useParams } from 'react-router-dom';
import { Icon } from '../../components/Icon';
import { Card, ErrorState, Spinner } from '../../components/ui';
import { uz } from '../../i18n/uz';
import type { CourseProgress } from '../../lib/types';
import { useAsync } from '../../lib/useAsync';
import { useAuth } from '../auth/AuthContext';
import { SectionView } from './content';
import { learnApi } from './learnApi';

/** Lesson details: objectives, status, start/continue, and the full readable content (offline too). */
export function LessonPage() {
  const { code = '' } = useParams();
  const { status } = useAuth();
  const signedIn = status === 'authenticated';
  const lesson = useAsync((signal) => learnApi.lesson(code, signal), [code]);
  const progress = useAsync<CourseProgress | null>(
    (signal) => (signedIn ? learnApi.courseProgress(signal) : Promise.resolve(null)),
    [signedIn, code],
  );

  if (lesson.state.status === 'loading') return <Spinner />;
  if (lesson.state.status === 'error') return <ErrorState error={lesson.state.error} onRetry={lesson.reload} />;
  const { data: l, fromCache } = lesson.state.data;
  const mine = progress.state.status === 'success' ? progress.state.data?.lessons.find((p) => p.code === code) : undefined;
  const locked = mine?.status === 'LOCKED';

  return (
    <article className="animate-in space-y-4">
      <nav aria-label="breadcrumb">
        <Link to="/learn" className="inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-brand">
          <Icon name="chevron" className="h-4 w-4 rotate-180" /> {uz.nav.learn}
        </Link>
      </nav>
      {fromCache && <p role="status" className="rounded-xl2 bg-surface-2 p-3 text-sm">{uz.lesson.offlineCopy}</p>}

      <header>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">
          {uz.learn.stage(l.stagePosition)} · {l.position}-dars
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">{l.titleUz}</h1>
        {l.titleZh && (
          <p lang="zh-CN" className="mt-0.5">
            <span className="font-han text-2xl">{l.titleZh}</span> <span className="text-muted">{l.titlePinyin}</span>
          </p>
        )}
        <p className="mt-2 text-muted">{l.summaryUz}</p>
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
          <span className="inline-flex items-center gap-1"><Icon name="clock" className="h-4 w-4" />{uz.lesson.minutes(l.estimatedMinutes)}</span>
          <span>{uz.lesson.exercises(l.practice.length, l.assessment.length)}</span>
          <span>{uz.lesson.passMark(l.passPercent)}</span>
          {mine?.bestPercent != null && <span>{uz.learn.best(mine.bestPercent)}</span>}
        </p>
      </header>

      <Card>
        <h2 className="font-semibold">{uz.lesson.objectives}</h2>
        <ul className="mt-2 space-y-1.5">
          {l.objectivesUz.map((o) => (
            <li key={o} className="flex gap-2">
              <Icon name="check" className="mt-0.5 h-5 w-5 shrink-0 text-jade" />
              <span>{o}</span>
            </li>
          ))}
        </ul>
        <div className="mt-5">
          {status === 'anonymous' ? (
            <Link to="/login" state={{ from: `/learn/lessons/${code}` }}
              className="flex min-h-[52px] items-center justify-center rounded-xl2 bg-brand px-4 font-semibold text-brand-fg">
              {uz.lesson.signInToStart}
            </Link>
          ) : locked ? (
            <div>
              <p className="flex items-center gap-2 font-semibold"><Icon name="lock" className="h-5 w-5" /> {uz.lesson.locked}</p>
              <p className="mt-1 text-sm">{uz.lesson.prerequisites}:</p>
              <ul className="mt-1 list-disc pl-5 text-sm">
                {l.prerequisites.filter((p) => mine?.missingPrerequisites.includes(p.code)).map((p) => (
                  <li key={p.code}><Link className="font-semibold text-brand" to={`/learn/lessons/${p.code}`}>{p.titleUz}</Link></li>
                ))}
              </ul>
            </div>
          ) : (
            <Link to={`/learn/lessons/${code}/play`}
              className="flex min-h-[52px] items-center justify-center gap-2 rounded-xl2 bg-brand px-4 font-semibold text-brand-fg">
              <Icon name="play" className="h-5 w-5" />
              {mine?.status === 'IN_PROGRESS' && mine.openAttemptId ? uz.lesson.continue
                : mine?.status === 'COMPLETED' ? uz.lesson.retake : uz.lesson.start}
            </Link>
          )}
        </div>
      </Card>

      <section aria-labelledby="content-title" className="space-y-6">
        <h2 id="content-title" className="text-xl font-bold">{uz.lesson.content}</h2>
        {l.sections.map((s) => <SectionView key={s.position} section={s} />)}
      </section>

      <footer className="rounded-xl2 border border-border p-4 text-sm text-muted">
        <p>{uz.lesson.draftNotice}</p>
        <p className="mt-2 font-semibold text-fg">{uz.lesson.sources}</p>
        <ul className="mt-1 space-y-0.5">
          {l.sources.map((s) => (
            <li key={s.code}>
              {s.url ? <a className="underline" href={s.url} target="_blank" rel="noreferrer">{s.title}</a> : s.title} — {s.license}
            </li>
          ))}
        </ul>
      </footer>
    </article>
  );
}
