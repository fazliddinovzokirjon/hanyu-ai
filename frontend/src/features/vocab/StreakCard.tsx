import { Card } from '../../components/ui';
import { uz } from '../../i18n/uz';
import type { Streak } from '../../lib/types';

/** Streak + the last seven learning days. Activity is shown by fill and by text, not colour alone. */
export function StreakCard({ streak, compact = false }: { streak: Streak; compact?: boolean }) {
  return (
    <Card>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold">{streak.current > 0 ? uz.vocab.streak(streak.current) : uz.vocab.streakNone}</h2>
        <span className={`text-sm ${streak.activeToday ? 'text-jade' : 'text-muted'}`}>
          {streak.activeToday ? uz.vocab.streakToday : uz.vocab.streakPending}
        </span>
      </div>
      <ol className="mt-3 grid grid-cols-7 gap-1.5" aria-label={uz.vocab.streakHint}>
        {streak.lastSevenDays.map((d) => {
          const wd = (new Date(`${d.date}T12:00:00Z`).getUTCDay() + 6) % 7;
          return (
            <li key={d.date} className="flex flex-col items-center gap-1" aria-label={`${d.date}: ${d.active ? '✓' : '—'}`}>
              <span
                className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold
                  ${d.active ? 'bg-jade text-white' : 'border border-border text-muted'}`}
                aria-hidden="true"
              >
                {d.active ? '✓' : ''}
              </span>
              <span className="text-xs text-muted" aria-hidden="true">{uz.vocab.weekday[wd]}</span>
            </li>
          );
        })}
      </ol>
      {!compact && (
        <p className="mt-3 text-sm text-muted">
          {uz.vocab.streakHint} {streak.longest > 0 && uz.vocab.longest(streak.longest)}
        </p>
      )}
    </Card>
  );
}
