import { apiRequest, authed, setAccessToken } from '../../lib/api';
import type { AuthResponse, LearningGoal, Me, UpdateDailyGoal, UpdateProfile, UpdateSettings } from '../../lib/types';

export interface RegisterInput {
  email: string;
  password: string;
  displayName: string;
  timezone?: string;
  learningGoal: LearningGoal;
}

async function startSession(promise: Promise<AuthResponse>): Promise<Me> {
  const res = await promise;
  setAccessToken(res.accessToken);
  return res.user;
}

export const authApi = {
  register: (input: RegisterInput) =>
    startSession(apiRequest<AuthResponse>('/api/v1/auth/register', { method: 'POST', body: input })),
  login: (email: string, password: string) =>
    startSession(apiRequest<AuthResponse>('/api/v1/auth/login', { method: 'POST', body: { email, password } })),
  logout: () => apiRequest<void>('/api/v1/auth/logout', { method: 'POST' }),
  logoutAll: () => authed<void>('/api/v1/auth/logout-all', { method: 'POST' }),
  changePassword: (currentPassword: string, newPassword: string) =>
    startSession(authed<AuthResponse>('/api/v1/me/password', { method: 'PUT', body: { currentPassword, newPassword } })),
  me: () => authed<Me>('/api/v1/me'),
  updateProfile: (body: UpdateProfile) => authed<Me>('/api/v1/me/profile', { method: 'PUT', body }),
  updateSettings: (body: UpdateSettings) => authed<Me>('/api/v1/me/settings', { method: 'PUT', body }),
  updateDailyGoal: (body: UpdateDailyGoal) => authed<Me>('/api/v1/me/daily-goal', { method: 'PUT', body }),
};
