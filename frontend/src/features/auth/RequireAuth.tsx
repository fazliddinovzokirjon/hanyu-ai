import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Card, Spinner } from '../../components/ui';
import { uz } from '../../i18n/uz';
import { useAuth } from './AuthContext';

/** Route guard: renders children only for a signed-in user, otherwise sends them to /login. */
export function RequireAuth() {
  const { status, retry } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <Spinner label={uz.auth.checking} />;
  if (status === 'offline') {
    return (
      <Card>
        <p className="font-medium">{uz.auth.offlineTitle}</p>
        <p className="mt-1 text-muted">{uz.auth.offlineBody}</p>
        <button type="button" onClick={retry} className="mt-4 rounded-full bg-brand px-4 py-2 text-sm font-semibold text-brand-fg">
          {uz.common.retry}
        </button>
      </Card>
    );
  }
  if (status === 'anonymous') {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  return <Outlet />;
}

/** Inverse guard for /login and /register: signed-in users go straight to the app. */
export function RedirectIfAuthenticated() {
  const { status } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <Spinner label={uz.auth.checking} />;
  if (status === 'authenticated') {
    const from = (location.state as { from?: string } | null)?.from;
    return <Navigate to={from && from.startsWith('/') && !from.startsWith('//') ? from : '/'} replace />;
  }
  return <Outlet />;
}
