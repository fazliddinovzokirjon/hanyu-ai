import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../../components/Icon';
import { Card, ErrorState, PageHeader, Spinner } from '../../components/ui';
import { uz } from '../../i18n/uz';
import { isCached } from '../../lib/contentCache';
import type { SrsQueue, VocabStats } from '../../lib/types';
import { useAsync } from '../../lib/useAsync';
import { PronunciationLinks } from '../pronunciation/PronunciationLinks';
import { StreakCard } from './StreakCard';
import { formatInterval, VOCAB_ALL, vocabApi } from './vocabApi';

/** Practice tab: today's queue, streak, difficult words, dictionary and statistics entry points. */
export function VocabHubPage() {
  const { state, reload } = useAsync<VocabStats>((signal) => vocabApi.stats(signal));
  const queue = useAsync((signal) => vocabApi.queue('DAILY', signal));

  return (
    <div className="animate-in space-y-4">
      <PageHeader title={uz.vocab.title} subtitle={uz.vocab.subtitle} />
      {state.status === 'loading' && <Spinner />}
      {state.status === 'error' && (
        <>
          <ErrorState error={state.error} onRetry={reload} />
          <p className="text-sm text-muted">{uz.vocab.offlineReview}</p>
          <Links total={null} />
          <PronunciationLinks />
        </>
      )}
      {state.status === 'success' && (
        <>
          <TodayCard stats={state.data} queue={queue.state.status === 'success' ? queue.state.data : null} />
          <StreakCard streak={state.data.streak} />
          <Card>
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-lg font-semibold">{uz.vocab.difficultTitle}</h2>
              <span className="text-sm text-muted">{uz.vocab.difficultCount(state.data.difficult)}</span>
            </div>
            <p className="mt-1 text-sm text-muted">{uz.vocab.difficultHint}</p>
            {state.data.difficult > 0 ? (
              <Link to="/practice/review?mode=difficult" className="mt-3 flex min-h-[48px] items-center justify-center rounded-xl2 border border-border font-semibold">
                {uz.vocab.practiceDifficult}
              </Link>
            ) : (
              <p className="mt-2 text-sm">{uz.vocab.noDifficult}</p>
            )}
          </Card>
          <Links total={state.data.totalWords} />
          <PronunciationLinks />
        </>
      )}
    </div>
  );
}

function TodayCard({ stats, queue }: { stats: VocabStats; queue: SrsQueue | null }) {
  const due = queue ? queue.counts.learning + queue.counts.review : stats.dueNow;
  const fresh = queue ? queue.counts.newCards : 0;
  const cardsReady = queue ? queue.cards.length : due;
  const nextDueAt = queue?.nextDueAt;
  return (
    <Card>
      <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">{uz.vocab.today}</h2>
      <dl className="mt-3 grid grid-cols-2 gap-3">
        <div>
          <dt className="text-xs text-muted">{uz.vocab.dueNow}</dt>
          <dd className="text-3xl font-bold">{due}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">{uz.vocab.newAvailable}</dt>
          <dd className="text-3xl font-bold">{fresh}</dd>
        </div>
      </dl>
      <p className="mt-2 text-sm text-muted">
        {uz.vocab.newOfGoal(stats.newToday, stats.newPerDay)} · {uz.vocab.reviewsToday(stats.reviewsToday)}
      </p>
      {cardsReady > 0 ? (
        <Link to="/practice/review" className="mt-4 flex min-h-[52px] items-center justify-between rounded-xl2 bg-brand px-5 text-lg font-semibold text-brand-fg">
          {uz.vocab.start}
          <Icon name="chevron" className="h-6 w-6" />
        </Link>
      ) : (
        <div className="mt-4 rounded-xl2 bg-jade/10 p-4">
          <p className="font-semibold text-jade">{uz.vocab.allDone}</p>
          <p className="mt-1 text-sm">
            {nextDueAt
              ? uz.vocab.nextAt(formatInterval(Math.max(60, (new Date(nextDueAt).getTime() - Date.now()) / 1000), uz.vocab.units))
              : uz.vocab.comeBackTomorrow}
          </p>
        </div>
      )}
    </Card>
  );
}

function Links({ total }: { total: number | null }) {
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    isCached(VOCAB_ALL).then((c) => alive && setSaved(c));
    return () => {
      alive = false;
    };
  }, []);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Link to="/practice/words" className="flex min-h-[64px] items-center justify-between rounded-xl2 border border-border bg-surface p-4">
        <span>
          <span className="block font-semibold">{uz.vocab.dictionary}</span>
          {total != null && <span className="block text-sm text-muted">{uz.vocab.dictionaryHint(total)}</span>}
        </span>
        <Icon name="chevron" className="h-5 w-5 text-muted" />
      </Link>
      <Link to="/practice/stats" className="flex min-h-[64px] items-center justify-between rounded-xl2 border border-border bg-surface p-4">
        <span>
          <span className="block font-semibold">{uz.vocab.stats}</span>
          <span className="block text-sm text-muted">{uz.vocab.statsHint}</span>
        </span>
        <Icon name="chart" className="h-5 w-5 text-muted" />
      </Link>
      {saved ? (
        <p className="flex items-center gap-2 text-sm text-jade sm:col-span-2" role="status">
          <Icon name="check" className="h-4 w-4" /> {uz.vocab.downloaded}
        </p>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await vocabApi.download();
              setSaved(true);
            } finally {
              setBusy(false);
            }
          }}
          className="flex min-h-[44px] items-center gap-2 text-sm font-semibold text-brand sm:col-span-2"
        >
          <Icon name="download" className="h-4 w-4" /> {uz.vocab.download}
        </button>
      )}
    </div>
  );
}
