import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ApiError, refreshSession, setAccessToken, setSessionExpiredListener } from '../../lib/api';
import { saveThemePreference } from '../../lib/theme';
import type { Me } from '../../lib/types';
import { authApi, type RegisterInput } from './authApi';

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous' | 'offline';

interface AuthContextValue {
  status: AuthStatus;
  user: Me | null;
  login: (email: string, password: string) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  /** Replace the cached user after a successful profile/settings update. */
  setUser: (me: Me) => void;
  retry: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function applyServerTheme(me: Me) {
  saveThemePreference(me.settings.theme.toLowerCase() as 'system' | 'light' | 'dark');
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUserState] = useState<Me | null>(null);
  const [attempt, setAttempt] = useState(0);

  const signedIn = useCallback((me: Me) => {
    setUserState(me);
    setStatus('authenticated');
    applyServerTheme(me);
  }, []);

  const signedOut = useCallback(() => {
    setAccessToken(null);
    setUserState(null);
    setStatus('anonymous');
  }, []);

  // Restore the session from the HttpOnly refresh cookie on start-up.
  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    refreshSession().then(
      (res) => {
        if (cancelled) return;
        if (res) signedIn(res.user);
        else signedOut();
      },
      (e: unknown) => {
        if (cancelled) return;
        setStatus(e instanceof ApiError && (e.code === 'NETWORK' || e.code === 'TIMEOUT') ? 'offline' : 'anonymous');
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt, signedIn, signedOut]);

  useEffect(() => {
    setSessionExpiredListener(signedOut);
    return () => setSessionExpiredListener(null);
  }, [signedOut]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      login: async (email, password) => signedIn(await authApi.login(email, password)),
      register: async (input) => signedIn(await authApi.register(input)),
      logout: async () => {
        try {
          await authApi.logout();
        } catch {
          /* offline: the local session still ends; the server token expires on its own */
        }
        signedOut();
      },
      logoutAll: async () => {
        await authApi.logoutAll();
        signedOut();
      },
      setUser: (me) => {
        setUserState(me);
        applyServerTheme(me);
      },
      retry: () => setAttempt((n) => n + 1),
    }),
    [status, user, signedIn, signedOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** Narrowed hook for screens behind <RequireAuth>. */
export function useCurrentUser(): Me {
  const { user } = useAuth();
  if (!user) throw new Error('useCurrentUser used outside an authenticated route');
  return user;
}

/** The signed-in user, or null on public pages. */
export function useCurrentUserOptional(): Me | null {
  return useAuth().user ?? null;
}
