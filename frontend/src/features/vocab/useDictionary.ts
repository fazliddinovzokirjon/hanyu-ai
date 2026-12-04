import { useEffect, useState } from 'react';
import type { DictionaryWord, VocabCategory, WordProgress } from '../../lib/types';
import { useAuth } from '../auth/AuthContext';
import { vocabApi } from './vocabApi';

export interface DictionaryData {
  words: DictionaryWord[];
  categories: VocabCategory[];
  progress: Map<string, WordProgress> | null; // null = could not load (offline)
  fromCache: boolean;
}

/** Dictionary (public, offline-capable) + the learner's progress overlay (online only). */
export function useDictionary() {
  const [state, setState] = useState<{ status: 'loading' } | { status: 'error'; error: unknown } | { status: 'success'; data: DictionaryData }>({ status: 'loading' });
  const [nonce, setNonce] = useState(0);
  const signedIn = useAuth().status === 'authenticated';
  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'loading' });
    Promise.all([
      vocabApi.all(controller.signal),
      vocabApi.categories(controller.signal),
      signedIn
        ? vocabApi.progress(controller.signal).then(
            (p) => new Map(p.map((x) => [x.vocabularyId, x])),
            () => null,
          )
        : Promise.resolve(null),
    ]).then(
      ([all, cats, progress]) =>
        !controller.signal.aborted &&
        setState({ status: 'success', data: { words: all.data, categories: cats.data, progress, fromCache: all.fromCache } }),
      (error) => !controller.signal.aborted && setState({ status: 'error', error }),
    );
    return () => controller.abort();
  }, [nonce, signedIn]);
  return { state, reload: () => setNonce((n) => n + 1), update: (p: WordProgress) =>
    setState((s) => (s.status === 'success' && s.data.progress
      ? { status: 'success', data: { ...s.data, progress: new Map(s.data.progress).set(p.vocabularyId, p) } }
      : s)) };
}
