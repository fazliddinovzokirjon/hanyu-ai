import { Link } from 'react-router-dom';
import { Icon } from '../../components/Icon';
import { uz } from '../../i18n/uz';

/** Entry points shown on the practice hub. */
export function PronunciationLinks() {
  const items = [
    { to: '/practice/tones', title: uz.pron.trainer, hint: uz.pron.trainerHint, icon: 'speaker' as const },
    { to: '/practice/pinyin', title: uz.pron.chart, hint: uz.pron.chartHint(412), icon: 'learn' as const },
    { to: '/practice/tones/stats', title: uz.pron.statsLink, hint: uz.pron.statsHint, icon: 'chart' as const },
  ];
  return (
    <section aria-labelledby="pron-title" className="space-y-3">
      <h2 id="pron-title" className="text-lg font-semibold">{uz.pron.hubTitle}</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        {items.map((i) => (
          <Link key={i.to} to={i.to} className="flex min-h-[64px] items-center justify-between gap-2 rounded-xl2 border border-border bg-surface p-4">
            <span>
              <span className="block font-semibold">{i.title}</span>
              <span className="block text-sm text-muted">{i.hint}</span>
            </span>
            <Icon name={i.icon} className="h-5 w-5 shrink-0 text-muted" />
          </Link>
        ))}
      </div>
    </section>
  );
}
