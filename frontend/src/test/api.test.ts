import { afterEach, describe, expect, it, vi } from 'vitest';
import { authed, hasAccessToken, refreshSession, setAccessToken, setSessionExpiredListener } from '../lib/api';
import { authResponse, mockApi } from './fixtures';
import { jsonResponse } from './renderRoute';

afterEach(() => {
  setAccessToken(null);
  setSessionExpiredListener(null);
});

describe('api client session handling', () => {
  it('sends the in-memory bearer token and never puts tokens in storage', async () => {
    setAccessToken('tok-1');
    const { calls } = mockApi({ 'GET /api/v1/me': () => jsonResponse({ ok: true }) });
    await authed('/api/v1/me');
    expect(calls[0]!.auth).toBe('Bearer tok-1');
    expect(JSON.stringify({ ...localStorage })).not.toContain('tok-1');
    expect(JSON.stringify({ ...sessionStorage })).not.toContain('tok-1');
  });

  it('on 401 refreshes once (single flight) and retries with the new token', async () => {
    setAccessToken('expired');
    let refreshes = 0;
    const { calls } = mockApi({
      'GET /api/v1/me': (c) =>
        c.auth === 'Bearer fresh' ? jsonResponse({ ok: true }) : jsonResponse({ code: 'UNAUTHORIZED' }, 401),
      'POST /api/v1/auth/refresh': () => {
        refreshes += 1;
        return jsonResponse(authResponse(undefined, 'fresh'));
      },
    });
    const [a, b] = await Promise.all([authed('/api/v1/me'), authed('/api/v1/me')]);
    expect(a).toEqual({ ok: true });
    expect(b).toEqual({ ok: true });
    expect(refreshes).toBe(1);
    expect(calls.filter((c) => c.auth === 'Bearer fresh')).toHaveLength(2);
  });

  it('notifies the session-expired listener when refresh is rejected', async () => {
    setAccessToken('expired');
    const expired = vi.fn();
    setSessionExpiredListener(expired);
    mockApi({ 'GET /api/v1/me': () => jsonResponse({ code: 'UNAUTHORIZED' }, 401) });
    await expect(authed('/api/v1/me')).rejects.toMatchObject({ code: 'UNAUTHORIZED', status: 401 });
    expect(expired).toHaveBeenCalledTimes(1);
    expect(hasAccessToken()).toBe(false);
  });

  it('retries once after REFRESH_CONFLICT (another tab rotated the cookie)', async () => {
    let n = 0;
    mockApi({
      'POST /api/v1/auth/refresh': () => {
        n += 1;
        return n === 1 ? jsonResponse({ code: 'REFRESH_CONFLICT' }, 409) : jsonResponse(authResponse(undefined, 'tab-2'));
      },
    });
    const res = await refreshSession();
    expect(res?.accessToken).toBe('tab-2');
    expect(n).toBe(2);
  });

  it('refresh rejects with NETWORK when offline so the UI can tell offline from logged out', async () => {
    mockApi({ 'POST /api/v1/auth/refresh': () => Promise.reject(new TypeError('Failed to fetch')) });
    await expect(refreshSession()).rejects.toMatchObject({ code: 'NETWORK' });
  });
});
