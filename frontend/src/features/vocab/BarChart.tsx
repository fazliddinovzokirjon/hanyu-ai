import { useState } from 'react';

export interface Bar {
  key: string;
  label: string; // short axis label
  full: string; // tooltip / accessible label
  value: number;
}

/**
 * Single-series magnitude bars (one hue → no legend; the heading names the series). Thin bars with
 * 4px rounded data-ends on a shared baseline, 2px gaps, recessive baseline, per-bar hover/focus
 * tooltip, and a visually hidden table so the numbers are available as text.
 */
export function BarChart({ title, bars, height = 112 }: { title: string; bars: Bar[]; height?: number }) {
  const [active, setActive] = useState<string | null>(null);
  const max = Math.max(1, ...bars.map((b) => b.value));
  const currentIndex = bars.findIndex((b) => b.key === active);
  const current = currentIndex >= 0 ? bars[currentIndex] : undefined;
  const heightPct = (v: number) => (v === 0 ? 0 : Math.max(4, (100 * v) / max));
  return (
    <figure>
      <figcaption className="font-semibold">{title}</figcaption>
      <div className="relative mt-3" style={{ height }}>
        <div className="absolute inset-x-0 bottom-0 border-b border-border" aria-hidden="true" />
        <ol className="absolute inset-0 flex items-end" style={{ gap: 2 }} aria-hidden="true">
          {bars.map((b) => (
            <li key={b.key} className="flex h-full flex-1 items-end justify-center"
              onMouseEnter={() => setActive(b.key)} onMouseLeave={() => setActive(null)}>
              <span
                tabIndex={0}
                onFocus={() => setActive(b.key)}
                onBlur={() => setActive(null)}
                className={`block w-full max-w-[28px] rounded-t-[4px] bg-jade outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-brand
                  ${active && active !== b.key ? 'opacity-40' : ''}`}
                style={{ height: `${heightPct(b.value)}%` }}
              />
            </li>
          ))}
        </ol>
        {current && (
          <div
            role="tooltip"
            className="pointer-events-none absolute z-10 -translate-x-1/2 whitespace-nowrap rounded-lg border border-border bg-surface px-2 py-1 text-xs shadow-card"
            // Anchored just above the hovered bar; kept inside the plot horizontally.
            style={{
              left: `${Math.min(88, Math.max(12, ((currentIndex + 0.5) / bars.length) * 100))}%`,
              bottom: `calc(${Math.min(heightPct(current.value), 78)}% + 6px)`,
            }}
          >
            {current.full}
          </div>
        )}
      </div>
      <div className="mt-1 flex text-[11px] text-muted" style={{ gap: 2 }} aria-hidden="true">
        {bars.map((b) => <span key={b.key} className="flex-1 truncate text-center">{b.label}</span>)}
      </div>
      <table className="sr-only">
        <caption>{title}</caption>
        <tbody>
          {bars.map((b) => (
            <tr key={b.key}><th scope="row">{b.full.split(':')[0]}</th><td>{b.value}</td></tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
