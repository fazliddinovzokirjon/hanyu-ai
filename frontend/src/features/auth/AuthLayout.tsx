import { Link, Outlet } from 'react-router-dom';
import { uz } from '../../i18n/uz';

/** Minimal chrome for /login and /register: brand, card, no tab bar. */
export function AuthLayout() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-10 pt-safe">
      <Link to="/learn" className="mb-6 flex items-center gap-2" aria-label={uz.app.name}>
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand font-han text-2xl text-brand-fg" aria-hidden="true">
          汉
        </span>
        <span className="text-xl font-bold tracking-tight">{uz.app.name}</span>
      </Link>
      <main className="w-full max-w-md animate-in rounded-xl2 border border-border bg-surface p-6 shadow-card sm:p-8">
        <Outlet />
      </main>
      <p className="mt-6 text-center text-sm text-muted">{uz.app.tagline}</p>
    </div>
  );
}
