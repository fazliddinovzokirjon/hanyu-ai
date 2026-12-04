import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../../components/Icon';
import { Card, ErrorState, PageHeader, Spinner } from '../../components/ui';
import { uz } from '../../i18n/uz';
import type { SrsRating, VocabStats } from '../../lib/types';
import { useAsync } from '../../lib/useAsync';
import { formatDateUz } from '../../lib/validation';
import { formatDuration } from '../learn/learnApi';
import { BarChart } from './BarChart';
import { StreakCard } from './StreakCard';
import { vocabApi } from './vocabApi';

export function VocabStatsPage() {
  const { state, reload } = useAsync<VocabStats>((signal) => vocabApi.stats(signal));
  if (state.status === 'loading') return <Spinner />;
  if (state.status === 'error') return <ErrorState error={state.error} onRetry={reload} />;
  const s = state.data;
  const day = (d: string) => formatDateUz(`${d}T12:00:00Z`, 'UTC').split(',')[0]!;
  const pct = (v?: number) => (v == null ? '—' : `${v}%`);

  return (
    <div className="animate-in space-y-4">
      <Link to="/practice" className="inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-brand">
        <Icon name="chevron" className="h-4 w-4 rotate-180" /> {uz.vocab.title}
      </Link>
      <PageHeader title={uz.vocab.statsTitle} subtitle={uz.vocab.statsSubtitle} />

      <Card>
        <h2 className="font-semibold">{uz.vocab.trueRetention}</h2>
        <p className="text-sm text-muted">{uz.vocab.trueRetentionHint}</p>
        <dl className="mt-3 grid grid-cols-3 gap-3">
          <Stat label={uz.vocab.days7} value={pct(s.trueRetention7d.percent)}
            note={s.trueRetention7d.total ? uz.vocab.ofReviews(s.trueRetention7d.passed, s.trueRetention7d.total) : uz.vocab.noData} />
          <Stat label={uz.vocab.days30} value={pct(s.trueRetention30d.percent)}
            note={s.trueRetention30d.total ? uz.vocab.ofReviews(s.trueRetention30d.passed, s.trueRetention30d.total) : uz.vocab.noData} />
          <Stat label={uz.vocab.predicted} value={pct(s.predictedRetentionPercent)} />
        </dl>
      </Card>

      <StreakCard streak={s.streak} compact />

      <Card>
        <h2 className="font-semibold">{uz.vocab.states}</h2>
        <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
          <Stat label={uz.vocab.notStartedLabel} value={s.notStarted} />
          <Stat label={uz.vocab.learningLabel} value={s.learning} />
          <Stat label={uz.vocab.reviewLabel} value={s.review} />
          <Stat label={uz.vocab.matureLabel} value={s.mature} />
          <Stat label={uz.vocab.difficultLabel} value={s.difficult} />
        </dl>
      </Card>

      <Card>
        <BarChart title={uz.vocab.forecast}
          bars={s.forecast.map((f) => ({ key: f.date, label: day(f.date).split('-')[0]!, full: uz.vocab.barLabel(day(f.date), f.due), value: f.due }))} />
      </Card>
      <Card>
        <BarChart title={uz.vocab.history}
          bars={s.history.map((h, i) => ({ key: h.date, label: i % 5 === 4 ? day(h.date).split('-')[0]! : '', full: uz.vocab.barLabel(day(h.date), h.reviews), value: h.reviews }))} />
      </Card>

      <Card>
        <h2 className="font-semibold">{uz.vocab.ratingsTitle}</h2>
        <dl className="mt-3 grid grid-cols-4 gap-3">
          {(['AGAIN', 'HARD', 'GOOD', 'EASY'] as SrsRating[]).map((r) => <Stat key={r} label={uz.vocab.ratings[r]!} value={s.ratingCounts[r]} />)}
        </dl>
        <dl className="mt-4 grid grid-cols-2 gap-3">
          <Stat label={uz.vocab.averageTime} value={s.averageSecondsPerReview == null ? '—' : s.averageSecondsPerReview === 0 ? uz.vocab.underSecond : uz.vocab.seconds(s.averageSecondsPerReview)} />
          <Stat label={uz.vocab.totalTime} value={formatDuration(s.reviewSeconds, uz.progress.duration, uz.progress.lessThanMinute)} />
        </dl>
      </Card>
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="text-xl font-bold">{value}</dd>
      {note && <dd className="text-xs text-muted">{note}</dd>}
    </div>
  );
}
