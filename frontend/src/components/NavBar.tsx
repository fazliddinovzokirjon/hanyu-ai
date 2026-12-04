import { NavLink } from 'react-router-dom';
import { Icon, type IconName } from './Icon';
import { uz } from '../i18n/uz';

export const NAV_ITEMS: { to: string; label: string; icon: IconName }[] = [
  { to: '/', label: uz.nav.home, icon: 'home' },
  { to: '/learn', label: uz.nav.learn, icon: 'learn' },
  { to: '/practice', label: uz.nav.practice, icon: 'practice' },
  { to: '/tutor', label: uz.nav.tutor, icon: 'tutor' },
  { to: '/profile', label: uz.nav.profile, icon: 'profile' },
];

/** Bottom tab bar on phones, vertical side rail from the `md` breakpoint. */
export function NavBar() {
  return (
    <nav
      aria-label={uz.nav.main}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 backdrop-blur pb-safe
                 md:inset-y-0 md:left-0 md:right-auto md:w-56 md:border-r md:border-t-0 md:pb-0"
    >
      <div className="hidden md:flex items-center gap-2 px-5 pt-6 pb-8">
        <span className="font-han text-2xl text-brand" aria-hidden="true">汉</span>
        <span className="font-semibold tracking-tight">{uz.app.name}</span>
      </div>
      <ul className="grid grid-cols-5 md:flex md:flex-col md:gap-1 md:px-3">
        {NAV_ITEMS.map((item) => (
          <li key={item.to}>
            <NavLink
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                [
                  'flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors',
                  'md:min-h-[44px] md:flex-row md:justify-start md:gap-3 md:rounded-xl md:px-3 md:text-sm',
                  isActive ? 'text-brand md:bg-brand/10' : 'text-muted hover:text-fg',
                ].join(' ')
              }
            >
              <Icon name={item.icon} className="h-6 w-6" />
              <span>{item.label}</span>
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
