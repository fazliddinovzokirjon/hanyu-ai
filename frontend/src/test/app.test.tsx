import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { mockApi } from './fixtures';
import { course } from './learnFixtures';
import { jsonResponse, renderRoute } from './renderRoute';

describe('navigation (signed in)', () => {
  it('shows the five Uzbek tabs and navigates between them', async () => {
    mockApi({}, { session: true });
    renderRoute('/');
    const nav = await screen.findByRole('navigation', { name: 'Asosiy menyu' });
    const labels = within(nav).getAllByRole('link').map((l) => l.textContent);
    expect(labels).toEqual(['Bosh sahifa', 'Oʻrganish', 'Mashq', 'AI Ustoz', 'Profil']);

    await userEvent.click(within(nav).getByRole('link', { name: /AI Ustoz/ }));
    expect(await screen.findByRole('heading', { name: 'AI Ustoz' })).toBeInTheDocument();
    expect(screen.getByText('6-bosqichda qoʻshiladi')).toBeInTheDocument();
  });

  it('home greets the user by name and shows their own daily goal and backend status', async () => {
    mockApi({}, { session: true });
    renderRoute('/');
    expect(await screen.findByRole('heading', { name: 'Xush kelibsiz, Ali!' })).toBeInTheDocument();
    expect(await screen.findByText('Server ulangan')).toBeInTheDocument();
    expect(screen.getByText('50 daqiqa')).toBeInTheDocument();
    expect(screen.getByText('Kuniga 10 ta yangi soʻz')).toBeInTheDocument();
    expect(screen.getByText('你好')).toBeInTheDocument();
  });

  it('home reports an unreachable backend', async () => {
    mockApi({ 'GET /api/v1/system/health': () => Promise.reject(new TypeError('Failed to fetch')) }, { session: true });
    renderRoute('/');
    expect(await screen.findByText('Server bilan aloqa yoʻq')).toBeInTheDocument();
  });
});

describe('learn: course overview (public)', () => {
  it('renders stages and lessons from the API without signing in', async () => {
    const { spy } = mockApi({ 'GET /api/v1/courses/zh-practical': () => jsonResponse(course) });
    renderRoute('/learn');
    expect(await screen.findByRole('heading', { name: 'Oʻrganish' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Pinyin va xitoycha boʻgʻin/ })).toHaveAttribute('href', '/learn/lessons/pinyin-intro');
    expect(screen.getByText('Kundalik muloqot')).toBeInTheDocument();
    expect(screen.getByText(/Natijalaringiz saqlanishi uchun/)).toBeInTheDocument();
    expect(spy).toHaveBeenCalledWith('/api/v1/courses/zh-practical', expect.anything());
  });

  it('maps API error codes to Uzbek messages and retries', async () => {
    let calls = 0;
    mockApi({
      'GET /api/v1/courses/zh-practical': () => {
        calls += 1;
        return calls === 1 ? jsonResponse({ code: 'INTERNAL_ERROR', status: 500 }, 500) : jsonResponse(course);
      },
    });
    renderRoute('/learn');
    expect(await screen.findByRole('alert')).toHaveTextContent('Kutilmagan xatolik yuz berdi.');
    await userEvent.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    expect(await screen.findByRole('link', { name: /Bosh tovushlar/ })).toBeInTheDocument();
  });

  it('shows a network error message when offline and nothing is saved', async () => {
    mockApi({ 'GET /api/v1/courses/zh-practical': () => Promise.reject(new TypeError('Failed to fetch')) });
    renderRoute('/learn');
    expect(await screen.findByRole('alert')).toHaveTextContent('Server bilan bogʻlanib boʻlmadi');
  });
});

describe('unknown route', () => {
  it('renders the not-found page', async () => {
    mockApi({});
    renderRoute('/nope');
    expect(await screen.findByText('Soʻralgan maʼlumot topilmadi.')).toBeInTheDocument();
  });
});

describe('route protection', () => {
  it.each(['/', '/practice', '/tutor', '/profile'])('redirects anonymous visitors from %s to login', async (path) => {
    mockApi({});
    const { router } = renderRoute(path);
    expect(await screen.findByRole('heading', { name: 'Kirish' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(screen.queryByRole('navigation', { name: 'Asosiy menyu' })).not.toBeInTheDocument();
  });

  it('signed-in users visiting /login are sent to the app', async () => {
    mockApi({}, { session: true });
    const { router } = renderRoute('/login');
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });

  it('shows an offline notice (not the login form) when the session cannot be checked', async () => {
    let attempts = 0;
    mockApi(
      {
        'POST /api/v1/auth/refresh': () => {
          attempts += 1;
          return attempts === 1 ? Promise.reject(new TypeError('Failed to fetch')) : jsonResponse({ code: 'INVALID_REFRESH_TOKEN' }, 401);
        },
      },
    );
    renderRoute('/profile');
    expect(await screen.findByText('Internet aloqasi kerak')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    expect(await screen.findByRole('heading', { name: 'Kirish' })).toBeInTheDocument();
  });
});
