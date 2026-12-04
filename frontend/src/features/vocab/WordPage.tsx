import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Icon } from '../../components/Icon';
import { Card, ErrorState, Spinner } from '../../components/ui';
import { errorMessage, uz } from '../../i18n/uz';
import { ApiError } from '../../lib/api';
import { formatDateUz } from '../../lib/validation';
import { SentenceRow, WordCard } from '../learn/content';
import { useDictionary } from './useDictionary';
import { vocabApi } from './vocabApi';

export function WordPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { state, reload, update } = useDictionary();
  const [error, setError] = useState<string | null>(null);
  if (state.status === 'loading') return <Spinner />;
  if (state.status === 'error') return <ErrorState error={state.error} onRetry={reload} />;
  const word = state.data.words.find((w) => w.id === id);
  if (!word) return <ErrorState error={new ApiError('NOT_FOUND', 404, '')} />;
  const p = state.data.progress?.get(id);
  const category = state.data.categories.find((c) => c.code === word.category);

  return (
    <div className="animate-in space-y-4">
      <Link to="/practice/words" className="inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-brand">
        <Icon name="chevron" className="h-4 w-4 rotate-180" /> {uz.vocab.dictionary}
      </Link>
      <h1 className="sr-only">{uz.vocab.wordDetails}: {word.hanzi}</h1>
      <ul><WordCard word={{ ...word, pinyinNumeric: '', examples: [] }} /></ul>
      {category && <p className="text-sm text-muted">{category.titleUz}</p>}

      <Card>
        {state.data.progress === null ? (
          <p className="text-sm text-muted">{uz.vocab.offlineProgress}</p>
        ) : p ? (
          <dl className="space-y-1 text-sm">
            <div><dt className="sr-only">status</dt><dd className="font-semibold">{p.difficult ? uz.vocab.status.DIFFICULT : uz.vocab.kind[p.state]}</dd></div>
            <dd>{uz.vocab.due(formatDateUz(p.dueAt))}</dd>
            <dd>{uz.vocab.recall(Math.round(p.retrievability * 100))}</dd>
            <dd>{uz.vocab.stabilityDays(p.stability.toFixed(1))}</dd>
            <dd className="text-muted">{uz.vocab.reps(p.reps, p.lapses)}</dd>
          </dl>
        ) : (
          <p className="text-sm text-muted">{uz.vocab.notStarted}</p>
        )}
        {error && <p role="alert" className="mt-2 text-sm text-brand">{error}</p>}
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <button type="button" onClick={() => navigate(`/practice/review?ids=${word.id}`)}
            className="min-h-[48px] rounded-xl2 bg-brand px-4 font-semibold text-brand-fg">
            {uz.vocab.learnNow}
          </button>
          {p && (
            <button type="button"
              onClick={async () => {
                setError(null);
                try {
                  update(await vocabApi.flag(word.id, !p.flaggedDifficult));
                } catch (e) {
                  setError(errorMessage(e instanceof ApiError ? e.code : undefined));
                }
              }}
              aria-pressed={p.flaggedDifficult}
              className="min-h-[48px] rounded-xl2 border border-border px-4 font-semibold">
              {p.flaggedDifficult ? uz.vocab.unflag : uz.vocab.flag}
            </button>
          )}
        </div>
      </Card>

      {word.examples.length > 0 && (
        <section>
          <h2 className="mb-2 font-semibold">{uz.lesson.examples}</h2>
          <ul className="space-y-3">{word.examples.map((s) => <SentenceRow key={s.id} sentence={s} />)}</ul>
        </section>
      )}
      {word.lessons.length > 0 && (
        <section>
          <h2 className="mb-2 font-semibold">{uz.vocab.inLessons}</h2>
          <ul className="flex flex-wrap gap-2">
            {word.lessons.map((l) => (
              <li key={l.code}><Link to={`/learn/lessons/${l.code}`} className="inline-flex min-h-[44px] items-center rounded-full border border-border px-3 text-sm">{l.titleUz}</Link></li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
