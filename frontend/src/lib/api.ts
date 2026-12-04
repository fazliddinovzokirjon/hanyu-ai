/**
 * Typed API client.
 *
 * - Errors are normalised to ApiError with a stable `code` (mapped to Uzbek text in i18n).
 * - The access token lives only in memory (this module). The refresh token is an HttpOnly
 *   cookie that JavaScript can never read; it is sent automatically to /api/v1/auth/*.
 * - Authenticated requests that get 401 trigger one silent refresh (single-flight) and are
 *   retried once. If refresh fails, the session-expired listener is notified.
 */
import type { AuthResponse } from './types';

export class ApiError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
    message: string,
    public readonly requestId?: string,
    public readonly fieldErrors: { field: string; code: string }[] = [],
    public readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';
const CREDENTIALS: RequestCredentials = BASE ? 'include' : 'same-origin';
const DEFAULT_TIMEOUT_MS = 10_000;

// --- in-memory session -------------------------------------------------------------------

let accessToken: string | null = null;
let onSessionExpired: (() => void) | null = null;
let refreshInFlight: Promise<AuthResponse | null> | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function hasAccessToken(): boolean {
  return accessToken !== null;
}

export function setSessionExpiredListener(listener: (() => void) | null): void {
  onSessionExpired = listener;
}

// --- low-level fetch -----------------------------------------------------------------------

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  auth?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
}

async function send(path: string, opts: RequestOptions): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort('timeout'), opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const onAbort = () => controller.abort(opts.signal?.reason);
  opts.signal?.addEventListener('abort', onAbort);

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (opts.auth && accessToken) headers.Authorization = `Bearer ${accessToken}`;

  try {
    return await fetch(`${BASE}${path}`, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      credentials: CREDENTIALS,
      signal: controller.signal,
    });
  } catch (e) {
    if (controller.signal.aborted && controller.signal.reason === 'timeout') {
      throw new ApiError('TIMEOUT', 0, 'Request timed out');
    }
    if (opts.signal?.aborted) throw e;
    throw new ApiError('NETWORK', 0, 'Network error');
  } finally {
    clearTimeout(timeout);
    opts.signal?.removeEventListener('abort', onAbort);
  }
}

async function toError(res: Response): Promise<ApiError> {
  let code = 'UNKNOWN';
  let requestId: string | undefined;
  let fieldErrors: { field: string; code: string }[] = [];
  try {
    const body = (await res.json()) as {
      code?: string;
      requestId?: string;
      errors?: { field: string; code: string }[];
    };
    code = body.code ?? code;
    requestId = body.requestId;
    fieldErrors = body.errors ?? [];
  } catch {
    /* non-JSON error body */
  }
  if (code === 'UNKNOWN' && res.status === 503) code = 'SERVICE_UNAVAILABLE';
  if (code === 'UNKNOWN' && res.status === 429) code = 'RATE_LIMITED';
  const retryAfter = Number(res.headers.get('Retry-After'));
  return new ApiError(code, res.status, `HTTP ${res.status}`, requestId, fieldErrors,
    Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined);
}

async function parse<T>(res: Response): Promise<T> {
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

// --- public API ----------------------------------------------------------------------------

export async function apiRequest<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  let res = await send(path, opts);
  if (res.status === 401 && opts.auth) {
    const refreshed = await refreshSession().catch(() => null);
    if (refreshed) {
      res = await send(path, opts);
    } else {
      setAccessToken(null);
      onSessionExpired?.();
    }
  }
  if (!res.ok) throw await toError(res);
  return parse<T>(res);
}

/** Public GET (kept for Phase 1 callers). */
export function apiGet<T>(path: string, init: { signal?: AbortSignal; timeoutMs?: number } = {}): Promise<T> {
  return apiRequest<T>(path, init);
}

/** Authenticated request helper. */
export function authed<T>(path: string, opts: Omit<RequestOptions, 'auth'> = {}): Promise<T> {
  return apiRequest<T>(path, { ...opts, auth: true });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Exchanges the HttpOnly refresh cookie for a new access token. Concurrent callers share one
 * request. Resolves to null when there is no valid session; rejects with ApiError on network
 * problems so callers can tell "logged out" from "offline".
 */
export function refreshSession(): Promise<AuthResponse | null> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      for (let attempt = 0; attempt < 2; attempt++) {
        const res = await send('/api/v1/auth/refresh', { method: 'POST' });
        if (res.ok) {
          const body = (await res.json()) as AuthResponse;
          setAccessToken(body.accessToken);
          return body;
        }
        const err = await toError(res);
        // Another tab rotated the cookie a moment ago; the browser now holds the new one.
        if (err.code === 'REFRESH_CONFLICT' && attempt === 0) {
          await sleep(400);
          continue;
        }
        if (res.status === 401 || res.status === 403) {
          setAccessToken(null);
          return null;
        }
        throw err;
      }
      setAccessToken(null);
      return null;
    })().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}
