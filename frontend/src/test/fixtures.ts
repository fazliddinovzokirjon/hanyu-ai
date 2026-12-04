import { vi } from 'vitest';
import type { AuthResponse, Me } from '../lib/types';
import { jsonResponse } from './renderRoute';

export function makeUser(overrides: Partial<Me> = {}): Me {
  return {
    id: '7d1d7a43-2c1b-4a49-9a51-2f4b2c1f0a11',
    email: 'ali@example.uz',
    role: 'USER',
    createdAt: '2026-12-01T10:00:00Z',
    profile: {
      displayName: 'Ali',
      interfaceLanguage: 'uz',
      timezone: 'Asia/Tashkent',
      learningGoal: 'LIVE_IN_CHINA',
      currentLevel: { code: 'A0', titleUz: 'Mutlaq boshlangʻich' },
    },
    settings: {
      theme: 'SYSTEM',
      audioSpeed: 1,
      showPinyin: true,
      remindersEnabled: false,
      reminderTime: '19:00',
      reminderDays: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'],
    },
    dailyGoal: {
      vocabularyMinutes: 10,
      pronunciationMinutes: 10,
      listeningMinutes: 10,
      speakingMinutes: 10,
      conversationMinutes: 10,
      newWordsPerDay: 10,
      totalMinutes: 50,
    },
    ...overrides,
  };
}

export function authResponse(user: Me = makeUser(), token = 'access-1'): AuthResponse {
  return { accessToken: token, tokenType: 'Bearer', expiresIn: 900, user };
}

export interface Call {
  method: string;
  url: string;
  body: unknown;
  auth: string | null;
}

type Handler = (call: Call) => Response | Promise<Response>;

/**
 * Routes mocked fetch calls by "METHOD /path". Unmatched calls fail loudly.
 * `session: true` answers the start-up refresh with a valid session.
 */
export function mockApi(handlers: Record<string, Handler>, opts: { session?: boolean | Me } = {}) {
  const calls: Call[] = [];
  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const call: Call = { method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined, auth: headers.Authorization ?? null };
    calls.push(call);
    const key = `${method} ${url}`;
    if (handlers[key]) return handlers[key](call);
    if (key === 'POST /api/v1/auth/refresh') {
      if (opts.session) {
        const user = typeof opts.session === 'object' ? opts.session : makeUser();
        return jsonResponse(authResponse(user));
      }
      return jsonResponse({ code: 'INVALID_REFRESH_TOKEN', status: 401 }, 401);
    }
    if (key === 'GET /api/v1/system/health') {
      return jsonResponse({ status: 'UP', database: true, version: 'dev', time: '' });
    }
    throw new Error(`Unmocked request: ${key}`);
  });
  return { spy, calls };
}
