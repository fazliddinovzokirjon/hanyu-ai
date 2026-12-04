import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../../components/Icon';
import { SpeakButton } from '../../components/SpeakButton';
import { Card, ErrorState, PageHeader, Spinner } from '../../components/ui';
import { uz } from '../../i18n/uz';
import { isCached } from '../../lib/contentCache';
import type { PinyinChart, PinyinSyllable } from '../../lib/types';
import { useAsync } from '../../lib/useAsync';
import { PINYIN_CHART, pronunciationApi } from './pronunciationApi';
import { markTone } from './tones';
import { VoicePicker } from './VoicePicker';

export const TONE_TEXT: Record<number, string> = { 1: 'text-tone1', 2: 'text-tone2', 3: 'text-tone3', 4: 'text-tone4' };

/** Public, offline-capable pinyin chart: initials × finals, tap a syllable for its four tones. */
export function PinyinChartPage() {
  const { state, reload } = useAsync((signal) => pronunciationApi.chart(signal));
  return (
    <div className="animate-in space-y-4">
      <PageHeader title={uz.pron.chartTitle} subtitle={uz.pron.chartSubtitle} />
      {state.status === 'loading' && <Spinner />}
      {state.status === 'error' && <ErrorState error={state.error} onRetry={reload} />}
      {state.status === 'success' && <Chart chart={state.data.data} fromCache={state.data.fromCache} />}
    </div>
  );
}

function Chart({ chart, fromCache }: { chart: PinyinChart; fromCache: boolean }) {
  const [selected, setSelected] = useState<PinyinSyllable | null>(null);
  const [query, setQuery] = useState('');
  const detail = useRef<HTMLDivElement>(null);
  const cells = useMemo(() => {
    const m = new Map<string, PinyinSyllable>();
    chart.syllables.forEach((s) => m.set(`${s.initial}|${s.fin}`, s));
    return m;
  }, [chart]);
  const q = query.trim().toLowerCase().replace(/v/g, 'ü');
  const finals = chart.finals.filter((f) => chart.syllables.some((s) => s.fin === f && (!q || s.syllable.startsWith(q))));

  useEffect(() => {
    if (selected) detail.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [selected]);

  return (
    <>
      {fromCache && <p className="text-sm text-muted">{uz.pron.fromCache}</p>}
      <Card>
        <VoicePicker />
      </Card>
      {selected && (
        <div ref={detail}>
          <SyllableCard syllable={selected} onClose={() => setSelected(null)} />
        </div>
      )}
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={uz.pron.filter}
        aria-label={uz.pron.filter}
        className="block min-h-[44px] w-full rounded-xl2 border border-border bg-surface px-3"
      />
      <div className="max-h-[70vh] overflow-auto rounded-xl2 border border-border bg-surface">
        <table className="border-separate border-spacing-0 text-sm" aria-label={uz.pron.chartTitle}>
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 top-0 z-20 bg-surface p-2 text-left text-xs text-muted">
                {uz.pron.final} \ {uz.pron.initial}
              </th>
              {chart.initials.map((i) => (
                <th key={i || '-'} scope="col" className="sticky top-0 z-10 bg-surface p-2 font-semibold">
                  {i || uz.pron.noInitial}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {finals.map((f) => (
              <tr key={f}>
                <th scope="row" className="sticky left-0 z-10 bg-surface p-2 text-left font-semibold">
                  {f}
                </th>
                {chart.initials.map((i) => {
                  const s = cells.get(`${i}|${f}`);
                  if (!s || (q && !s.syllable.startsWith(q))) return <td key={i || '-'} className="p-0.5" />;
                  const active = selected?.syllable === s.syllable;
                  return (
                    <td key={i || '-'} className="p-0.5">
                      <button
                        type="button"
                        onClick={() => setSelected(s)}
                        aria-pressed={active}
                        className={`min-h-[40px] min-w-[48px] rounded-lg px-1.5 transition
                          ${active ? 'bg-brand text-brand-fg' : s.tones.length ? 'bg-bg hover:bg-brand/10' : 'text-muted hover:bg-brand/10'}`}
                      >
                        {s.syllable}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <DownloadChart />
      <p className="text-xs text-muted">{uz.pron.source}</p>
    </>
  );
}

function SyllableCard({ syllable, onClose }: { syllable: PinyinSyllable; onClose: () => void }) {
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-2xl font-bold" aria-label={uz.pron.selected(syllable.syllable)}>
          {syllable.syllable}
        </h2>
        <button type="button" onClick={onClose} aria-label={uz.pron.close} className="flex h-11 w-11 items-center justify-center rounded-full border border-border">
          <Icon name="close" className="h-5 w-5" />
        </button>
      </div>
      <ul className="mt-3 divide-y divide-border">
        {[1, 2, 3, 4].map((t) => {
          const ex = syllable.tones.find((x) => x.tone === t);
          return (
            <li key={t} className="flex items-center gap-3 py-3">
              <span className="w-20 shrink-0">
                <span className={`block text-2xl font-semibold ${TONE_TEXT[t]}`}>{ex?.pinyin ?? markTone(syllable.syllable, t)}</span>
                <span className="block text-xs text-muted">{uz.pron.tone(t)}</span>
              </span>
              {ex ? (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="font-han text-2xl" lang="zh-CN">{ex.hanzi}</span>
                    <span className="ml-2 text-sm text-muted">{ex.glossEn}</span>
                  </span>
                  <SpeakButton text={ex.hanzi} label={`${uz.pron.playNormal}: ${ex.pinyin}`} />
                  <SpeakButton text={ex.hanzi} rate={0.6} label={`${uz.pron.playSlow}: ${ex.pinyin}`} />
                </>
              ) : (
                <span className="flex-1 text-sm text-muted">{uz.pron.noExample}</span>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function DownloadChart() {
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    let alive = true;
    isCached(PINYIN_CHART).then((c) => alive && setSaved(c));
    return () => {
      alive = false;
    };
  }, []);
  if (saved) {
    return (
      <p className="flex items-center gap-2 text-sm text-jade" role="status">
        <Icon name="check" className="h-4 w-4" /> {uz.pron.chartDownloaded}
      </p>
    );
  }
  return (
    <button
      type="button"
      onClick={async () => {
        await pronunciationApi.download();
        setSaved(true);
      }}
      className="flex min-h-[44px] items-center gap-2 text-sm font-semibold text-brand"
    >
      <Icon name="download" className="h-4 w-4" /> {uz.pron.downloadChart}
    </button>
  );
}
