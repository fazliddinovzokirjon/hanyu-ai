import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Icon } from '../../components/Icon';
import { ErrorState, Spinner } from '../../components/ui';
import { errorMessage, uz } from '../../i18n/uz';
import { ApiError } from '../../lib/api';
import type { QueueCard, SrsRating, SrsSession } from '../../lib/types';
import { useCurrentUser } from '../auth/AuthContext';
import { Flashcard } from './Flashcard';
import { formatInterval, newClientId, vocabApi } from './vocabApi';

const RATINGS: SrsRating[] = ['AGAIN', 'HARD', 'GOOD', 'EASY'];
const RATING_STYLE: Record<SrsRating, string> = {
  AGAIN: 'border-brand text-brand',
  HARD: 'border-warn text-warn',
  GOOD: 'border-jade text-jade',
  EASY: 'border-tone1 text-tone1',
};

type Mode = 'DAILY' | 'DIFFICULT' | 'EXTRA';

/** One review session: flip, rate, repeat. Ratings are idempotent (client id), so retries are safe. */
export function ReviewPage() {
  const [params] = useSearchParams();
  const ids = params.get('ids')?.split(',').filter(Boolean) ?? [];
  const mode: Mode = ids.length ? 'EXTRA' : params.get('mode') === 'difficult' ? 'DIFFICULT' : 'DAILY';
  const user = useCurrentUser();

  const [session, setSession] = useState<SrsSession | null>(null);
  const [cards, setCards] = useState<QueueCard[]>([]);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [rateError, setRateError] = useState<string | null>(null);
  const [done, setDone] = useState<SrsSession | null>(null);
  const [reviewed, setReviewed] = useState(0);
  const [advancing, setAdvancing] = useState(false);
  const shownAt = useRef(Date.now());
  const pending = useRef<{ clientReviewId: string; rating: SrsRating } | null>(null);
  const activeSeconds = useRef(0);

  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') activeSeconds.current += 1;
    }, 1000);
    return () => clearInterval(t);
  }, []);

  const loadQueue = useCallback(
    () => (mode === 'EXTRA' ? vocabApi.cards(ids) : vocabApi.queue(mode === 'DIFFICULT' ? 'DIFFICULT' : 'DAILY')),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode, ids.join(',')],
  );

  const start = useCallback(async () => {
    setLoadError(null);
    try {
      const [s, q] = await Promise.all([vocabApi.startSession(mode), loadQueue()]);
      setSession(s);
      setCards(q.cards);
      setIndex(0);
      shownAt.current = Date.now();
    } catch (e) {
      setLoadError(e);
    }
  }, [mode, loadQueue]);

  useEffect(() => {
    void start();
  }, [start]);

  const finish = useCallback(async () => {
    if (!session) return;
    try {
      setDone(await vocabApi.finishSession(session.id, activeSeconds.current));
    } catch {
      setDone({ ...session, reviewCount: reviewed });
    }
  }, [session, reviewed]);

  const rate = useCallback(
    async (rating: SrsRating) => {
      const card = cards[index];
      if (!card || !session || busy) return;
      // Reuse the id when retrying the same rating after a failure: the server applies it once.
      if (!pending.current || pending.current.rating !== rating) pending.current = { clientReviewId: newClientId(), rating };
      setBusy(true);
      setRateError(null);
      try {
        await vocabApi.review({
          clientReviewId: pending.current.clientReviewId,
          vocabularyId: card.vocabularyId,
          rating,
          sessionId: session.id,
          durationMs: Math.min(Date.now() - shownAt.current, 3_600_000),
        });
        pending.current = null;
        setReviewed((n) => n + 1);
        // Never show the rated card again while the next one is loading: advance first, flip after.
        if (index + 1 < cards.length) {
          setIndex(index + 1);
          setRevealed(false);
        } else {
          setAdvancing(true);
          if (mode === 'DAILY') {
            // Cards in learning steps (1–10 min) come back from the server queue.
            // The rating is already saved; if the follow-up fetch fails, end the session gracefully.
            const next = await vocabApi.queue('DAILY').catch(() => ({ cards: [] as QueueCard[] }));
            if (next.cards.length) {
              setCards(next.cards);
              setIndex(0);
              setRevealed(false);
            } else {
              await finish();
            }
          } else {
            await finish();
          }
          setAdvancing(false);
        }
        shownAt.current = Date.now();
      } catch (e) {
        const code = e instanceof ApiError ? e.code : undefined;
        setRateError(code === 'NETWORK' || code === 'TIMEOUT' ? uz.vocab.reviewFailed : errorMessage(code));
        setAdvancing(false);
      } finally {
        setBusy(false);
      }
    },
    [cards, index, session, busy, mode, finish],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (done || (e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (!revealed && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault();
        setRevealed(true);
      } else if (revealed && ['1', '2', '3', '4'].includes(e.key)) {
        void rate(RATINGS[Number(e.key) - 1]!);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [revealed, rate, done]);

  if (loadError) {
    return (
      <div className="space-y-3">
        <ErrorState error={loadError} onRetry={() => void start()} />
        <p className="text-sm text-muted">{uz.vocab.offlineReview}</p>
        <Link to="/practice" className="font-semibold text-brand">{uz.vocab.backToHub}</Link>
      </div>
    );
  }
  if (done) return <Summary session={done} />;
  if (!session || advancing) return <Spinner />;
  if (cards.length === 0) {
    return (
      <div className="space-y-4">
        <p className="rounded-xl2 bg-jade/10 p-5 font-semibold text-jade" role="status">{uz.vocab.emptyQueue}</p>
        <Link to="/practice" className="font-semibold text-brand">{uz.vocab.backToHub}</Link>
      </div>
    );
  }

  const card = cards[Math.min(index, cards.length - 1)]!;
  return (
    <div className="animate-in mx-auto max-w-xl">
      <header className="mb-4 flex items-center gap-3">
        <Link to="/practice" aria-label={uz.vocab.end} className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-surface-2"
          onClick={(e) => {
            e.preventDefault();
            void finish();
          }}>
          <Icon name="close" className="h-6 w-6" />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-muted">
            <span className="font-semibold text-fg">{uz.vocab.kind[card.kind]}</span> · {uz.vocab.progress(index + 1, cards.length)}
          </p>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuemin={0}
            aria-valuemax={cards.length} aria-valuenow={index} aria-label={uz.vocab.remaining(cards.length - index)}>
            <div className="h-full bg-brand transition-all" style={{ width: `${(100 * index) / cards.length}%` }} />
          </div>
        </div>
      </header>

      <Flashcard word={card.word} revealed={revealed} slowRate={Math.min(user.settings.audioSpeed, 0.75)} />

      {rateError && <p role="alert" className="mt-4 rounded-xl2 border border-brand/40 bg-brand/5 p-3">{rateError}</p>}

      {!revealed ? (
        <div className="mt-5">
          <button type="button" onClick={() => setRevealed(true)}
            className="min-h-[56px] w-full rounded-xl2 bg-brand px-5 text-lg font-semibold text-brand-fg">
            {uz.vocab.show}
          </button>
          <p className="mt-2 text-center text-sm text-muted">{uz.vocab.showHint}</p>
        </div>
      ) : (
        <div className="mt-5">
          <p className="mb-2 text-center text-sm font-semibold">{uz.vocab.rate}</p>
          <div className="grid grid-cols-4 gap-2">
            {RATINGS.map((r, i) => (
              <button key={r} type="button" disabled={busy} onClick={() => void rate(r)}
                aria-label={`${uz.vocab.ratings[r]} — ${uz.vocab.ratingHelp[r]}, ${formatInterval(card.previews[r], uz.vocab.units)} (${i + 1})`}
                className={`flex min-h-[64px] flex-col items-center justify-center rounded-xl2 border-2 bg-surface px-1 disabled:opacity-50 ${RATING_STYLE[r]}`}>
                <span className="font-semibold">{uz.vocab.ratings[r]}</span>
                <span className="text-xs text-muted">{formatInterval(card.previews[r], uz.vocab.units)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <p className="mt-4 hidden text-center text-xs text-muted sm:block">{uz.vocab.keyboard}</p>
    </div>
  );
}

function Summary({ session }: { session: SrsSession }) {
  const total = session.newCount + session.reviewCount;
  return (
    <div className="animate-in mx-auto max-w-xl space-y-4">
      <div className="rounded-xl2 border border-border bg-surface p-6 text-center">
        <h1 className="text-2xl font-bold">{uz.vocab.sessionDone}</h1>
        <p className="mt-1">{uz.vocab.sessionSummary(total)}</p>
        <dl className="mt-4 grid grid-cols-4 gap-2">
          {(['AGAIN', 'HARD', 'GOOD', 'EASY'] as SrsRating[]).map((r) => (
            <div key={r}>
              <dt className="text-xs text-muted">{uz.vocab.ratings[r]}</dt>
              <dd className="text-xl font-bold">
                {{ AGAIN: session.againCount, HARD: session.hardCount, GOOD: session.goodCount, EASY: session.easyCount }[r]}
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <Link to="/practice" className="flex min-h-[52px] items-center justify-center rounded-xl2 bg-brand font-semibold text-brand-fg">
        {uz.vocab.backToHub}
      </Link>
      <Link to="/practice/stats" className="flex min-h-[48px] items-center justify-center font-semibold text-brand">
        {uz.vocab.stats}
      </Link>
    </div>
  );
}
