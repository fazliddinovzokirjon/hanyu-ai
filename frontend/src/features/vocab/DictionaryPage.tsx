import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../../components/Icon';
import { ErrorState, PageHeader, Spinner } from '../../components/ui';
import { uz } from '../../i18n/uz';
import type { DictionaryWord, WordProgress } from '../../lib/types';
import { TonedPinyin } from '../learn/content';
import { useAuth } from '../auth/AuthContext';
import { useDictionary } from './useDictionary';
import { formatInterval, matches } from './vocabApi';

type StatusFilter = 'ALL' | 'NEW' | 'LEARNING' | 'REVIEW' | 'DIFFICULT';

export function statusOf(p?: WordProgress): Exclude<StatusFilter, 'ALL' | 'DIFFICULT'> {
  if (!p) return 'NEW';
  return p.state === 'REVIEW' ? 'REVIEW' : 'LEARNING';
}

/** Search + category/status filters, computed on the device so it also works offline. */
export function DictionaryPage() {
  const { state, reload } = useDictionary();
  const { status: auth } = useAuth();
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState<StatusFilter>('ALL');

  const filtered = useMemo(() => {
    if (state.status !== 'success') return [];
    const { words, progress } = state.data;
    return words.filter((w) => {
      if (category && w.category !== category) return false;
      const p = progress?.get(w.id);
      if (status === 'DIFFICULT' && !p?.difficult) return false;
      if (status !== 'ALL' && status !== 'DIFFICULT' && statusOf(p) !== status) return false;
      return matches(w, q);
    });
  }, [state, q, category, status]);

  if (state.status === 'loading') return <Spinner />;
  if (state.status === 'error') return <ErrorState error={state.error} onRetry={reload} />;
  const { categories, progress, fromCache } = state.data;

  return (
    <div className="animate-in">
      <nav aria-label="breadcrumb">
        <Link to="/practice" className="inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-brand">
          <Icon name="chevron" className="h-4 w-4 rotate-180" /> {uz.vocab.title}
        </Link>
      </nav>
      <PageHeader title={uz.vocab.dictionary} />
      {(fromCache || progress === null) && (
        <p role="status" className="mb-3 rounded-xl2 bg-surface-2 p-3 text-sm">
          {fromCache ? uz.lesson.offlineCopy : ''}{' '}
          {progress === null ? (auth === 'anonymous' ? uz.vocab.signInForProgress : uz.vocab.offlineProgress) : ''}
        </p>
      )}
      <div className="space-y-2">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={uz.vocab.search}
          aria-label={uz.vocab.search}
          className="min-h-[48px] w-full rounded-xl2 border border-border bg-surface px-4"
        />
        <div className="grid grid-cols-2 gap-2">
          <select aria-label={uz.vocab.allCategories} value={category} onChange={(e) => setCategory(e.target.value)}
            className="min-h-[44px] rounded-xl2 border border-border bg-surface px-3">
            <option value="">{uz.vocab.allCategories}</option>
            {categories.map((c) => <option key={c.code} value={c.code}>{c.titleUz} ({c.wordCount})</option>)}
          </select>
          <select aria-label={uz.vocab.status.ALL} value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)}
            disabled={progress === null} className="min-h-[44px] rounded-xl2 border border-border bg-surface px-3">
            {(['ALL', 'NEW', 'LEARNING', 'REVIEW', 'DIFFICULT'] as StatusFilter[]).map((s) => (
              <option key={s} value={s}>{uz.vocab.status[s]}</option>
            ))}
          </select>
        </div>
      </div>
      <p className="mt-3 text-sm text-muted" aria-live="polite">{uz.vocab.results(filtered.length)}</p>
      {filtered.length === 0 ? (
        <p className="mt-4 text-muted">{uz.vocab.noResults}</p>
      ) : (
        <ul aria-label={uz.vocab.dictionary} className="mt-2 divide-y divide-border rounded-xl2 border border-border bg-surface">
          {filtered.map((w) => <WordRow key={w.id} word={w} progress={progress?.get(w.id)} known={progress !== null} />)}
        </ul>
      )}
    </div>
  );
}

function WordRow({ word, progress, known }: { word: DictionaryWord; progress?: WordProgress; known: boolean }) {
  const st = statusOf(progress);
  return (
    <li>
      <Link to={`/practice/words/${word.id}`} className="flex min-h-[64px] items-center gap-3 px-4 py-2">
        <span lang="zh-CN" className="w-20 shrink-0 font-han text-2xl">{word.hanzi}</span>
        <span className="min-w-0 flex-1">
          <span className="block"><TonedPinyin pinyin={word.pinyin} tones={word.tones} /></span>
          <span className="block truncate text-sm text-muted">{word.meaningUz}</span>
        </span>
        {known && (
          <span className="shrink-0 text-right text-xs">
            <span className={`block font-semibold ${progress?.difficult ? 'text-brand' : st === 'REVIEW' ? 'text-jade' : 'text-muted'}`}>
              {progress?.difficult ? uz.vocab.status.DIFFICULT : uz.vocab.status[st]}
            </span>
            {progress && (
              <span className="block text-muted">
                {formatInterval(Math.max(60, (new Date(progress.dueAt).getTime() - Date.now()) / 1000), uz.vocab.units)}
              </span>
            )}
          </span>
        )}
      </Link>
    </li>
  );
}
