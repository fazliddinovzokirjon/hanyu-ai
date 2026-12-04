import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../../components/Icon';
import { Card, ErrorState, PageHeader, Spinner } from '../../components/ui';
import { uz } from '../../i18n/uz';
import { downloadLessons, isCached } from '../../lib/contentCache';
import type { CourseDetail, CourseProgress, LessonProgress, LessonSummary, StageWithLessons } from '../../lib/types';
import { useAsync } from '../../lib/useAsync';
import { useAuth } from '../auth/AuthContext';
import { learnApi } from './learnApi';

/** Course overview + learning roadmap. Public; progress is overlaid when signed in. */
export function CoursePage() {
  const { status } = useAuth();
  const signedIn = status === 'authenticated';
  const course = useAsync((signal) => learnApi.course(signal));
  const progress = useAsync<CourseProgress | null>(
    (signal) => (signedIn ? learnApi.courseProgress(signal) : Promise.resolve(null)),
    [signedIn],
  );

  if (course.state.status === 'loading') return <Spinner />;
  if (course.state.status === 'error') return <ErrorState error={course.state.error} onRetry={course.reload} />;
  const { data, fromCache } = course.state.data;
  const prog = progress.state.status === 'success' ? progress.state.data : null;
  const byCode = new Map(prog?.lessons.map((l) => [l.code, l]) ?? []);

  return (
    <div className="animate-in">
      <PageHeader title={uz.learn.title} subtitle={uz.learn.subtitle} />
      {fromCache && <p role="status" className="mb-4 rounded-xl2 bg-surface-2 p-3 text-sm">{uz.lesson.offlineCopy}</p>}
      {prog ? (
        <Card className="mb-4">
          <p className="font-semibold">{uz.learn.progressLine(prog.completedLessons, prog.totalLessons)}</p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
            <div className="h-full bg-jade" style={{ width: `${(100 * prog.completedLessons) / Math.max(1, prog.totalLessons)}%` }} />
          </div>
          {prog.nextLesson && (
            <Link
              to={`/learn/lessons/${prog.nextLesson.code}`}
              className="mt-4 flex min-h-[48px] items-center justify-between rounded-xl2 bg-brand px-4 font-semibold text-brand-fg"
            >
              <span>{uz.home.nextLesson(prog.nextLesson.titleUz)}</span>
              <Icon name="chevron" className="h-5 w-5" />
            </Link>
          )}
        </Card>
      ) : (
        status === 'anonymous' && (
          <p className="mb-4 rounded-xl2 border border-border bg-surface p-4 text-sm">
            {uz.learn.signInToTrack}{' '}
            <Link to="/register" className="font-semibold text-brand">{uz.auth.toRegister}</Link>
          </p>
        )
      )}
      <ol className="space-y-4">
        {data.stages.map((stage) => (
          <li key={stage.code}>
            <StageBlock stage={stage} progress={byCode} />
          </li>
        ))}
      </ol>
      <p className="mt-6 text-sm text-muted">{uz.learn.honesty}</p>
    </div>
  );
}

function StageBlock({ stage, progress }: { stage: StageWithLessons; progress: Map<string, LessonProgress> }) {
  const [open, setOpen] = useState(stage.position === 1);
  return (
    <Card>
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex w-full items-start gap-4 text-left">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand/10 text-lg font-bold text-brand">
          {stage.position}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-semibold uppercase tracking-wide text-muted">
            {uz.learn.stage(stage.position)} · {uz.learn.level} {stage.level.code}
            {stage.level.hskEquivalent ? ` · ${stage.level.hskEquivalent}` : ''}
          </span>
          <span className="mt-0.5 block text-lg font-semibold">{stage.titleUz}</span>
          <span className="block" lang="zh-CN">
            <span className="font-han text-xl">{stage.titleZh}</span> <span className="text-muted">{stage.titlePinyin}</span>
          </span>
          <span className="mt-1 block text-sm text-muted">{uz.learn.lessonsCount(stage.lessons.length)}</span>
        </span>
        <Icon name="chevron" className={`mt-3 h-5 w-5 shrink-0 transition ${open ? 'rotate-90' : ''}`} />
      </button>
      {open && (
        <div className="mt-4">
          <p className="text-muted">{stage.descriptionUz}</p>
          {stage.lessons.length === 0 ? (
            <p className="mt-3 text-sm text-muted">{uz.learn.noLessonsYet}</p>
          ) : (
            <>
              <ol className="mt-4 space-y-2">
                {stage.lessons.map((l) => (
                  <li key={l.code}>
                    <LessonRow lesson={l} progress={progress.get(l.code)} all={stage.lessons} />
                  </li>
                ))}
              </ol>
              <DownloadButton codes={stage.lessons.map((l) => l.code)} />
            </>
          )}
        </div>
      )}
    </Card>
  );
}

function LessonRow({ lesson, progress, all }: { lesson: LessonSummary; progress?: LessonProgress; all: LessonSummary[] }) {
  const status = progress?.status;
  const locked = status === 'LOCKED';
  const titleOf = (code: string) => all.find((l) => l.code === code)?.titleUz ?? code;
  return (
    <Link
      to={`/learn/lessons/${lesson.code}`}
      className={`flex min-h-[64px] items-center gap-3 rounded-xl2 border border-border p-3 transition hover:border-brand/60 ${locked ? 'opacity-70' : ''}`}
    >
      <span
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold
          ${status === 'COMPLETED' ? 'bg-jade text-white' : status === 'IN_PROGRESS' ? 'bg-brand text-brand-fg' : 'bg-surface-2'}`}
        aria-hidden="true"
      >
        {status === 'COMPLETED' ? <Icon name="check" className="h-5 w-5" /> : locked ? <Icon name="lock" className="h-4 w-4" /> : lesson.position}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium">
          {lesson.titleUz}{' '}
          {lesson.titleZh && <span lang="zh-CN" className="font-han text-muted">{lesson.titleZh}</span>}
        </span>
        <span className="block text-sm text-muted">
          {status ? uz.learn.status[status] : uz.lesson.minutes(lesson.estimatedMinutes)}
          {progress?.bestPercent != null ? ` · ${uz.learn.best(progress.bestPercent)}` : ''}
          {locked && progress && progress.missingPrerequisites.length > 0
            ? ` · ${uz.learn.requires(progress.missingPrerequisites.map(titleOf).join(', '))}`
            : ''}
        </span>
      </span>
      <Icon name="chevron" className="h-5 w-5 shrink-0 text-muted" />
    </Link>
  );
}

function DownloadButton({ codes }: { codes: string[] }) {
  const [state, setState] = useState<{ phase: 'idle' | 'busy' | 'done' | 'error'; done: number }>({ phase: 'idle', done: 0 });
  useEffect(() => {
    let alive = true;
    Promise.all(codes.map((c) => isCached(`/api/v1/lessons/${c}`))).then((r) => {
      if (alive && r.length > 0 && r.every(Boolean)) setState({ phase: 'done', done: codes.length });
    });
    return () => {
      alive = false;
    };
  }, [codes]);
  if (state.phase === 'done') {
    return (
      <p className="mt-4 flex items-center gap-2 text-sm text-jade" role="status">
        <Icon name="check" className="h-4 w-4" /> {uz.learn.downloaded}
      </p>
    );
  }
  return (
    <div className="mt-4">
      <button
        type="button"
        disabled={state.phase === 'busy'}
        onClick={async () => {
          setState({ phase: 'busy', done: 0 });
          try {
            await downloadLessons(codes, (done) => setState({ phase: 'busy', done }));
            setState({ phase: 'done', done: codes.length });
          } catch {
            setState((s) => ({ phase: 'error', done: s.done }));
          }
        }}
        className="flex min-h-[44px] items-center gap-2 text-sm font-semibold text-brand disabled:opacity-60"
      >
        <Icon name="download" className="h-4 w-4" />
        {state.phase === 'busy' ? uz.learn.downloading(state.done, codes.length) : uz.learn.downloadAll}
      </button>
      {state.phase === 'error' && <p role="alert" className="text-sm text-brand">{uz.errors.NETWORK}</p>}
    </div>
  );
}

export type { CourseDetail };
