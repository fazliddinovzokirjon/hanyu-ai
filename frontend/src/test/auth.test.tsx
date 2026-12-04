import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { authResponse, makeUser, mockApi } from './fixtures';
import { jsonResponse, renderRoute } from './renderRoute';

afterEach(() => vi.restoreAllMocks());

describe('login', () => {
  it('validates required fields on the client', async () => {
    const { calls } = mockApi({});
    renderRoute('/login');
    await userEvent.click(await screen.findByRole('button', { name: 'Kirish' }));
    expect(screen.getAllByText('Bu maydonni toʻldiring.')).toHaveLength(2);
    expect(calls.some((c) => c.url === '/api/v1/auth/login')).toBe(false);
  });

  it('signs in and returns to the page the user originally wanted', async () => {
    const { calls } = mockApi({ 'POST /api/v1/auth/login': () => jsonResponse(authResponse()) });
    const { router } = renderRoute('/profile');
    await screen.findByRole('heading', { name: 'Kirish' });
    await userEvent.type(screen.getByLabelText('Elektron pochta'), '  ali@example.uz ');
    await userEvent.type(screen.getByLabelText('Parol'), 'Parol2024');
    await userEvent.click(screen.getByRole('button', { name: 'Kirish' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/profile'));
    expect(await screen.findByRole('heading', { name: 'Profil' })).toBeInTheDocument();
    const login = calls.find((c) => c.url === '/api/v1/auth/login')!;
    expect(login.body).toEqual({ email: 'ali@example.uz', password: 'Parol2024' });
  });

  it('shows the Uzbek message for wrong credentials and clears the password', async () => {
    mockApi({ 'POST /api/v1/auth/login': () => jsonResponse({ code: 'INVALID_CREDENTIALS', status: 401 }, 401) });
    renderRoute('/login');
    await userEvent.type(await screen.findByLabelText('Elektron pochta'), 'ali@example.uz');
    await userEvent.type(screen.getByLabelText('Parol'), 'Notogri123');
    await userEvent.click(screen.getByRole('button', { name: 'Kirish' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Elektron pochta yoki parol notoʻgʻri.');
    expect(screen.getByLabelText('Parol')).toHaveValue('');
  });

  it('explains rate limiting using Retry-After', async () => {
    mockApi({
      'POST /api/v1/auth/login': () => jsonResponse({ code: 'RATE_LIMITED', status: 429 }, 429, { 'Retry-After': '120' }),
    });
    renderRoute('/login');
    await userEvent.type(await screen.findByLabelText('Elektron pochta'), 'ali@example.uz');
    await userEvent.type(screen.getByLabelText('Parol'), 'Notogri123');
    await userEvent.click(screen.getByRole('button', { name: 'Kirish' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Juda koʻp urinish. 2 daqiqadan soʻng');
  });

  it('can reveal the password', async () => {
    mockApi({});
    renderRoute('/login');
    const pw = await screen.findByLabelText('Parol');
    expect(pw).toHaveAttribute('type', 'password');
    await userEvent.click(screen.getByRole('button', { name: 'Parolni koʻrsatish' }));
    expect(pw).toHaveAttribute('type', 'text');
  });
});

describe('registration', () => {
  it('shows live password rules and blocks weak passwords', async () => {
    const { calls } = mockApi({});
    renderRoute('/register');
    await userEvent.type(await screen.findByLabelText('Ismingiz'), 'Dilnoza');
    await userEvent.type(screen.getByLabelText('Elektron pochta'), 'dilnoza@example.uz');
    await userEvent.type(screen.getByLabelText('Parol'), 'abcdefgh');
    expect(screen.getByText('Kamida bitta raqam').className).toContain('text-muted');
    expect(screen.getByText('Kamida 8 ta belgi').className).toContain('text-jade');
    await userEvent.click(screen.getByRole('button', { name: 'Hisob yaratish' }));
    expect(await screen.findByText(/harf va raqamni/)).toBeInTheDocument();
    expect(calls.some((c) => c.url === '/api/v1/auth/register')).toBe(false);
  });

  it('creates the account with the chosen goal and detected timezone, then opens the dashboard', async () => {
    const realFormat = Intl.DateTimeFormat;
    vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(
      ((...args: ConstructorParameters<typeof Intl.DateTimeFormat>) => {
        const f = new realFormat(...args);
        const opts = f.resolvedOptions();
        return Object.assign(f, { resolvedOptions: () => ({ ...opts, timeZone: 'Asia/Samarkand' }) });
      }) as unknown as typeof Intl.DateTimeFormat,
    );
    const user = makeUser({ email: 'dilnoza@example.uz' });
    user.profile.displayName = 'Dilnoza';
    const { calls } = mockApi({ 'POST /api/v1/auth/register': () => jsonResponse(authResponse(user), 201) });
    const { router } = renderRoute('/register');
    await userEvent.type(await screen.findByLabelText('Ismingiz'), ' Dilnoza ');
    await userEvent.type(screen.getByLabelText('Elektron pochta'), 'dilnoza@example.uz');
    await userEvent.type(screen.getByLabelText('Parol'), 'Xitoy2025');
    await userEvent.selectOptions(screen.getByLabelText('Asosiy maqsadingiz'), 'WORK');
    await userEvent.click(screen.getByRole('button', { name: 'Hisob yaratish' }));

    expect(await screen.findByRole('heading', { name: 'Xush kelibsiz, Dilnoza!' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
    const body = calls.find((c) => c.url === '/api/v1/auth/register')!.body as Record<string, unknown>;
    expect(body).toMatchObject({ displayName: 'Dilnoza', email: 'dilnoza@example.uz', password: 'Xitoy2025', learningGoal: 'WORK' });
    expect(body.timezone).toBe('Asia/Samarkand');
    expect(screen.queryByText(/Asia\/Samarkand/)).toBeNull(); // form is gone after success
  });

  it('omits a non-regional timezone such as UTC so the server default applies', async () => {
    const realFormat = Intl.DateTimeFormat;
    vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(
      ((...args: ConstructorParameters<typeof Intl.DateTimeFormat>) => {
        const f = new realFormat(...args);
        const opts = f.resolvedOptions();
        return Object.assign(f, { resolvedOptions: () => ({ ...opts, timeZone: 'UTC' }) });
      }) as unknown as typeof Intl.DateTimeFormat,
    );
    const { calls } = mockApi({ 'POST /api/v1/auth/register': () => jsonResponse(authResponse(), 201) });
    renderRoute('/register');
    await userEvent.type(await screen.findByLabelText('Ismingiz'), 'Ali');
    await userEvent.type(screen.getByLabelText('Elektron pochta'), 'ali@example.uz');
    await userEvent.type(screen.getByLabelText('Parol'), 'Xitoy2025');
    await userEvent.click(screen.getByRole('button', { name: 'Hisob yaratish' }));
    await waitFor(() => expect(calls.some((c) => c.url === '/api/v1/auth/register')).toBe(true));
    const body = calls.find((c) => c.url === '/api/v1/auth/register')!.body as Record<string, unknown>;
    expect(body.timezone).toBeUndefined();
  });

  it('reports an already registered e-mail and maps server field errors', async () => {
    let n = 0;
    mockApi({
      'POST /api/v1/auth/register': () => {
        n += 1;
        return n === 1
          ? jsonResponse({ code: 'EMAIL_TAKEN', status: 409 }, 409)
          : jsonResponse({ code: 'VALIDATION_FAILED', status: 400, errors: [{ field: 'email', code: 'Email' }] }, 400);
      },
    });
    renderRoute('/register');
    await userEvent.type(await screen.findByLabelText('Ismingiz'), 'Ali');
    await userEvent.type(screen.getByLabelText('Elektron pochta'), 'ali@example.uz');
    await userEvent.type(screen.getByLabelText('Parol'), 'Xitoy2025');
    await userEvent.click(screen.getByRole('button', { name: 'Hisob yaratish' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('allaqachon roʻyxatdan oʻtgan');

    await userEvent.click(screen.getByRole('button', { name: 'Hisob yaratish' }));
    expect(await screen.findByText('Toʻgʻri elektron pochta manzilini kiriting.')).toBeInTheDocument();
  });
});

describe('logout', () => {
  it('revokes the server session and returns to the login page', async () => {
    const { calls } = mockApi({ 'POST /api/v1/auth/logout': () => jsonResponse(null, 204) }, { session: true });
    const { router } = renderRoute('/profile');
    await userEvent.click(await screen.findByRole('button', { name: 'Chiqish' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(calls.some((c) => c.method === 'POST' && c.url === '/api/v1/auth/logout')).toBe(true);
  });
});
