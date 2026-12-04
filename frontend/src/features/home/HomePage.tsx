import { Link } from 'react-router-dom';
import { Card } from '../../components/ui';
import { SpeakButton } from '../../components/SpeakButton';
import { Icon } from '../../components/Icon';
import { uz } from '../../i18n/uz';
import { apiGet } from '../../lib/api';
import type { Health, ProgressSummary } from '../../lib/types';
import { useAsync } from '../../lib/useAsync';
import { useCurrentUser } from '../auth/AuthContext';
import { learnApi } from '../learn/learnApi';
import { StreakCard } from '../vocab/StreakCard';
import { vocabApi } from '../vocab/vocabApi';

export function HomePage() {
  const { state: health } = useAsync<Health>((signal) => apiGet<Health>('/api/v1/system/health', { signal }));
  const backendUp = health.status === 'success' && health.data.status === 'UP';
  const { state: summaryState } = useAsync<ProgressSummary>((signal) => learnApi.summary(signal));
  const summary = summaryState.status === 'success' ? summaryState.data : null;
  const { state: vocabState } = useAsync((signal) => vocabApi.stats(signal));
  const vocab = vocabState.status === 'success' ? vocabState.data : null;
  const started = summary != null && (summary.completedAttempts > 0 || summary.totalAnswers > 0);
  const { profile, settings, dailyGoal } = useCurrentUser();
  const routine = [
    { key: 'vocab', label: uz.profile.goalLabels.vocabularyMinutes, minutes: dailyGoal.vocabularyMinutes },
    { key: 'pronunciation', label: uz.profile.goalLabels.pronunciationMinutes, minutes: dailyGoal.pronunciationMinutes },
    { key: 'listening', label: uz.profile.goalLabels.listeningMinutes, minutes: dailyGoal.listeningMinutes },
    { key: 'speaking', label: uz.profile.goalLabels.speakingMinutes, minutes: dailyGoal.speakingMinutes },
    { key: 'conversation', label: uz.profile.goalLabels.conversationMinutes, minutes: dailyGoal.conversationMinutes },
  ].filter((r) => r.minutes > 0);

  return (
    <div className="animate-in space-y-5">
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-brand">{uz.app.tagline}</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">{uz.home.greetingName(profile.displayName)}</h1>
          <p className="mt-2 text-muted">{uz.home.intro}</p>
        </div>
        {health.status !== 'loading' && (
          <span
            className={`mt-1 inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs ${
              backendUp ? 'bg-jade/10 text-jade' : 'bg-warn/10 text-warn'
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${backendUp ? 'bg-jade' : 'bg-warn'}`} aria-hidden="true" />
            {backendUp ? uz.common.backendOnline : uz.common.backendOffline}
          </span>
        )}
      </header>

      <Link
        to={summary?.nextLesson ? `/learn/lessons/${summary.nextLesson.code}` : '/learn'}
        className="flex items-center justify-between gap-3 rounded-xl2 bg-brand px-5 py-4 text-lg font-semibold text-brand-fg shadow-card
                   transition active:scale-[0.99]"
      >
        <span>
          {started ? uz.home.continue : uz.home.start}
          {summary?.nextLesson && <span className="block text-sm font-normal opacity-90">{summary.nextLesson.titleUz}</span>}
        </span>
        <Icon name="chevron" className="h-6 w-6 shrink-0" />
      </Link>

      {vocab && (
        <>
          <StreakCard streak={vocab.streak} compact />
          <Link to="/practice" className="flex items-center justify-between gap-3 rounded-xl2 border border-border bg-surface px-5 py-4">
            <span>
              <span className="block font-semibold">{uz.vocab.title}</span>
              <span className="block text-sm text-muted">
                {uz.vocab.dueNow}: {vocab.dueNow} · {uz.vocab.newOfGoal(vocab.newToday, vocab.newPerDay)}
              </span>
            </span>
            <Icon name="chevron" className="h-5 w-5 shrink-0" />
          </Link>
        </>
      )}

      <Card>
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">{uz.home.firstWords}</h2>
        <div className="mt-3 flex items-center justify-between gap-4">
          <div lang="zh-CN">
            <p className="font-han text-5xl leading-tight">你好</p>
            {settings.showPinyin && (
              <p className="mt-1 text-xl">
                <span className="text-tone3">nǐ</span> <span className="text-tone3">hǎo</span>
              </p>
            )}
          </div>
          <div className="flex gap-2">
            <SpeakButton text="你好" rate={settings.audioSpeed} label="Tinglash" />
            <SpeakButton text="你好" rate={0.6} label="Sekin tinglash" />
          </div>
        </div>
        <p className="mt-3 font-medium">Salom</p>
        <p className="mt-1 text-sm text-muted">
          Ikkala boʻgʻin ham 3-ohangda yoziladi, lekin ketma-ket ikki 3-ohangda birinchisi 2-ohangdek aytiladi: ní hǎo.
        </p>
      </Card>

      <Card>
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-lg font-semibold">{uz.home.dailyGoalTitle}</h2>
          <Link to="/profile#daily-goal" className="text-sm font-semibold text-brand">
            {uz.home.editGoal}
          </Link>
        </div>
        <ul className="mt-3 divide-y divide-border">
          {routine.map((r) => (
            <li key={r.key} className="flex items-center justify-between py-2.5">
              <span>{r.label}</span>
              <span className="text-sm text-muted">{uz.common.minutes(r.minutes)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 flex justify-between border-t border-border pt-3 font-semibold">
          <span>{uz.profile.total}</span>
          <span>{uz.common.minutes(dailyGoal.totalMinutes)}</span>
        </p>
        <p className="mt-2 text-sm text-muted">{uz.home.newWords(dailyGoal.newWordsPerDay)}</p>
      </Card>

      <Card>
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-lg font-semibold">{uz.home.progressTitle}</h2>
          {started && (
            <Link to="/progress" className="text-sm font-semibold text-brand">
              {uz.home.allProgress}
            </Link>
          )}
        </div>
        {summary && started ? (
          <>
            <p className="mt-2">{uz.home.progressLine(summary.completedLessons, summary.totalLessons, summary.accuracyPercent)}</p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
              <div className="h-full bg-jade" style={{ width: `${(100 * summary.completedLessons) / Math.max(1, summary.totalLessons)}%` }} />
            </div>
            {summary.weakTopics.length > 0 && (
              <p className="mt-3 text-sm">
                {uz.progress.weakTopics}: {summary.weakTopics.map((t) => uz.topics[t.topic]).join(', ')}
              </p>
            )}
          </>
        ) : (
          <p className="mt-2 text-muted">{uz.home.progressEmpty}</p>
        )}
      </Card>
    </div>
  );
}
