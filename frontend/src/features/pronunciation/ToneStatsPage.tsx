import { Link } from 'react-router-dom';
import { Card, ErrorState, PageHeader, Spinner } from '../../components/ui';
import { uz } from '../../i18n/uz';
import type { Accuracy, DrillType, ToneStats } from '../../lib/types';
import { useAsync } from '../../lib/useAsync';
import { pronunciationApi } from './pronunciationApi';

const TONE_BG: Record<string, string> = { '1': 'bg-tone1', '2': 'bg-tone2', '3': 'bg-tone3', '4': 'bg-tone4' };
const pct = (a: Accuracy) => (a.percent == null ? '—' : `${a.percent}%`);

/** Tone accuracy, confusion matrix, the 20 tone pairs and the minimal-pair milestone — all from the learner's own answers. */
export function ToneStatsPage() {
  const { state, reload } = useAsync<ToneStats>((signal) => pronunciationApi.stats(signal));
  return (
    <div className="animate-in space-y-4">
      <PageHeader title={uz.pron.statsTitle} subtitle={uz.pron.statsSubtitle} />
      {state.status === 'loading' && <Spinner />}
      {state.status === 'error' && <ErrorState error={state.error} onRetry={reload} />}
      {state.status === 'success' && <Stats s={state.data} />}
    </div>
  );
}

function Stats({ s }: { s: ToneStats }) {
  if (s.overall.answers === 0) {
    return (
      <Card>
        <p>{uz.pron.noAnswers}</p>
        <Link to="/practice/tones" className="mt-3 flex min-h-[48px] items-center justify-center rounded-xl2 bg-brand font-semibold text-brand-fg">
          {uz.pron.trainer}
        </Link>
      </Card>
    );
  }
  const m = s.minimalPairs;
  return (
    <>
      <Card>
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">{uz.pron.overall}</h2>
        <p className="mt-1 text-4xl font-bold">{pct(s.overall)}</p>
        <p className="text-sm text-muted">{uz.pron.answers(s.overall.answers)}</p>
        {s.weakTones.length > 0 && (
          <p className="mt-2 font-semibold text-warn">{uz.pron.weak(s.weakTones.map((t) => uz.pron.tone(Number(t))).join(', '))}</p>
        )}
      </Card>

      <Card>
        <h2 className="text-lg font-semibold">{uz.pron.milestone}</h2>
        <div className="mt-2 h-3 overflow-hidden rounded-full bg-border" aria-hidden>
          <div className={`h-full ${m.reached ? 'bg-jade' : 'bg-brand'}`} style={{ width: `${Math.min(100, (m.answers / m.required) * 100)}%` }} />
        </div>
        <p className={`mt-2 text-sm ${m.reached ? 'font-semibold text-jade' : ''}`} role="status">
          {m.reached ? uz.pron.milestoneReached : uz.pron.milestoneProgress(m.percent, m.answers, m.required)}
        </p>
      </Card>

      <Card>
        <h2 className="text-lg font-semibold">{uz.pron.byTone}</h2>
        <ul className="mt-3 space-y-3">
          {['1', '2', '3', '4'].map((t) => {
            const a = s.byTone[t]!;
            return (
              <li key={t}>
                <div className="flex justify-between text-sm">
                  <span className="font-semibold">
                    {uz.pron.tone(Number(t))} · {uz.pron.toneNames[t]}
                  </span>
                  <span>
                    {pct(a)} <span className="text-muted">({a.answers})</span>
                  </span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-border" aria-hidden>
                  <div className={`h-full ${TONE_BG[t]}`} style={{ width: `${a.percent ?? 0}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      </Card>

      <Card>
        <h2 className="text-lg font-semibold">{uz.pron.confusion}</h2>
        <p className="text-sm text-muted">{uz.pron.confusionHint}</p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-center text-sm" aria-label={uz.pron.confusion}>
            <thead>
              <tr>
                <th scope="col" className="p-2 text-left text-xs text-muted">
                  {uz.pron.heard} \ {uz.pron.chosen}
                </th>
                {['1', '2', '3', '4'].map((c) => (
                  <th key={c} scope="col" className="p-2">{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {['1', '2', '3', '4'].map((r) => {
                const row = s.confusion[r] ?? {};
                const total = Object.values(row).reduce((x, y) => x + y, 0);
                return (
                  <tr key={r}>
                    <th scope="row" className="p-2 text-left">{uz.pron.tone(Number(r))}</th>
                    {['1', '2', '3', '4'].map((c) => {
                      const n = row[c] ?? 0;
                      const share = total ? n / total : 0;
                      return (
                        <td key={c} className="p-1">
                          <span
                            className={`block rounded-lg p-2 ${r === c ? 'bg-jade/20' : n > 0 ? 'bg-warn/20' : ''}`}
                            style={{ opacity: n === 0 ? 0.5 : 0.5 + share / 2 }}
                          >
                            {n}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <h2 className="text-lg font-semibold">{uz.pron.pairs}</h2>
        <div className="mt-3 grid grid-cols-5 gap-1.5 text-center text-xs" role="list" aria-label={uz.pron.pairs}>
          {Object.entries(s.byPair).map(([p, a]) => (
            <div
              key={p}
              role="listitem"
              title={`${uz.pron.pairLabel(p)}: ${pct(a)}`}
              className={`rounded-lg border p-1.5 ${a.answers === 0 ? 'border-border text-muted' : (a.percent ?? 0) >= 80 ? 'border-jade bg-jade/15' : (a.percent ?? 0) >= 50 ? 'border-brand bg-brand/10' : 'border-warn bg-warn/15'}`}
            >
              <span className="block font-semibold">{p.replace('5', '0')}</span>
              <span className="block">{pct(a)}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <h2 className="text-lg font-semibold">{uz.pron.byType}</h2>
        <ul className="mt-2 divide-y divide-border">
          {(Object.keys(s.byType) as DrillType[]).map((t) => (
            <li key={t} className="flex justify-between py-2 text-sm">
              <span>{uz.pron.types[t]!.title}</span>
              <span>
                {pct(s.byType[t])} <span className="text-muted">({s.byType[t].answers})</span>
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
