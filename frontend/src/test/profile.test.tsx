import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Me } from '../lib/types';
import { authResponse, makeUser, mockApi, type Call } from './fixtures';
import { jsonResponse, renderRoute } from './renderRoute';

/** Echo server: applies PUT bodies to the user and returns it, like the real API. */
function echo(user: Me, part: 'profile' | 'settings' | 'dailyGoal') {
  return (call: Call) => {
    const body = call.body as Record<string, unknown>;
    if (part === 'dailyGoal') {
      const g = body as unknown as Me['dailyGoal'];
      const total = g.vocabularyMinutes + g.pronunciationMinutes + g.listeningMinutes + g.speakingMinutes + g.conversationMinutes;
      user.dailyGoal = { ...g, totalMinutes: total };
    } else if (part === 'profile') {
      user.profile = { ...user.profile, ...(body as Partial<Me['profile']>) };
    } else {
      user.settings = body as unknown as Me['settings'];
    }
    return jsonResponse(user);
  };
}

async function openProfile(handlers: Parameters<typeof mockApi>[0] = {}, user = makeUser()) {
  const api = mockApi(handlers, { session: user });
  renderRoute('/profile');
  await screen.findByRole('heading', { name: 'Profil' });
  return api;
}

describe('profile page', () => {
  it('shows account summary from the server', async () => {
    await openProfile();
    expect(screen.getByText('ali@example.uz')).toBeInTheDocument();
    expect(screen.getByText(/A0 · Mutlaq boshlangʻich/)).toBeInTheDocument();
  });

  it('updates name, goal and timezone; interface language is honestly Uzbek-only', async () => {
    const user = makeUser();
    const { calls } = await openProfile({ 'PUT /api/v1/me/profile': echo(user, 'profile') }, user);
    const section = screen.getByRole('region', { name: 'Shaxsiy maʼlumotlar' });
    expect(within(section).getByLabelText('Interfeys tili')).toBeDisabled();

    const name = within(section).getByLabelText('Ismingiz');
    await userEvent.clear(name);
    await userEvent.type(name, 'Jasur');
    await userEvent.selectOptions(within(section).getByLabelText('Asosiy maqsadingiz'), 'CONVERSATION');
    await userEvent.selectOptions(within(section).getByLabelText('Vaqt mintaqasi'), 'Asia/Shanghai');
    await userEvent.click(within(section).getByRole('button', { name: 'Saqlash' }));

    expect(await within(section).findByText(/Saqlandi/)).toBeInTheDocument();
    expect(calls.find((c) => c.url === '/api/v1/me/profile')!.body).toEqual({
      displayName: 'Jasur', interfaceLanguage: 'uz', timezone: 'Asia/Shanghai', learningGoal: 'CONVERSATION',
    });
    expect(calls.find((c) => c.url === '/api/v1/me/profile')!.auth).toBe('Bearer access-1');
  });

  it('edits the daily goal with steppers and blocks an empty plan', async () => {
    const user = makeUser();
    const { calls } = await openProfile({ 'PUT /api/v1/me/daily-goal': echo(user, 'dailyGoal') }, user);
    const section = screen.getByRole('region', { name: 'Kunlik oʻqish maqsadi' });

    await userEvent.click(within(section).getByRole('button', { name: 'Soʻz boyligi: oshirish' }));
    await userEvent.click(within(section).getByRole('button', { name: 'Gapirish: kamaytirish' }));
    await userEvent.click(within(section).getByRole('button', { name: 'Kuniga yangi soʻzlar: kamaytirish' }));
    expect(within(section).getByText('50 daqiqa')).toBeInTheDocument();
    await userEvent.click(within(section).getByRole('button', { name: 'Saqlash' }));
    await within(section).findByText(/Saqlandi/);
    expect(calls.find((c) => c.url === '/api/v1/me/daily-goal')!.body).toEqual({
      vocabularyMinutes: 15, pronunciationMinutes: 10, listeningMinutes: 10, speakingMinutes: 5,
      conversationMinutes: 10, newWordsPerDay: 9,
    });

    for (const label of ['Soʻz boyligi', 'Talaffuz', 'Tinglash', 'Gapirish', 'Amaliy suhbat']) {
      const minus = within(section).getByRole('button', { name: `${label}: kamaytirish` });
      while (!(minus as HTMLButtonElement).disabled) await userEvent.click(minus);
    }
    expect(within(section).getByRole('alert')).toHaveTextContent('5 daqiqadan 300 daqiqagacha');
    expect(within(section).getByRole('button', { name: 'Saqlash' })).toBeDisabled();
  });

  it('saves reminder preferences and requires at least one day', async () => {
    const user = makeUser();
    const { calls } = await openProfile({ 'PUT /api/v1/me/settings': echo(user, 'settings') }, user);
    const section = screen.getByRole('region', { name: 'Oʻqish eslatmalari' });
    expect(within(section).getByText(/hozircha eslatma kelmaydi/)).toBeInTheDocument();

    await userEvent.click(within(section).getByRole('switch', { name: 'Eslatmalarni yoqish' }));
    for (const day of ['Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba', 'Yakshanba']) {
      await userEvent.click(within(section).getByRole('button', { name: day }));
    }
    expect(within(section).getByRole('alert')).toHaveTextContent('Kamida bitta kunni tanlang.');
    expect(within(section).getByRole('button', { name: 'Saqlash' })).toBeDisabled();

    await userEvent.click(within(section).getByRole('button', { name: 'Dushanba' }));
    await userEvent.click(within(section).getByRole('button', { name: 'Juma' }));
    const time = within(section).getByLabelText('Eslatma vaqti');
    await userEvent.clear(time);
    await userEvent.type(time, '07:30');
    await userEvent.click(within(section).getByRole('button', { name: 'Saqlash' }));
    await within(section).findByText(/Saqlandi/);
    expect(calls.find((c) => c.url === '/api/v1/me/settings')!.body).toMatchObject({
      remindersEnabled: true, reminderTime: '07:30', reminderDays: ['MONDAY', 'FRIDAY'], theme: 'SYSTEM',
    });
  });

  it('theme choice applies immediately and is stored on the server', async () => {
    const user = makeUser();
    const { calls } = await openProfile({ 'PUT /api/v1/me/settings': echo(user, 'settings') }, user);
    await userEvent.click(screen.getByRole('radio', { name: 'Qorongʻi' }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    await waitFor(() => expect(calls.some((c) => c.url === '/api/v1/me/settings')).toBe(true));
    expect(calls.find((c) => c.url === '/api/v1/me/settings')!.body).toMatchObject({ theme: 'DARK' });
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Qorongʻi' })).toHaveAttribute('aria-checked', 'true'));
  });

  it('shows server errors in Uzbek when saving fails', async () => {
    await openProfile({ 'PUT /api/v1/me/settings': () => jsonResponse({ code: 'INTERNAL_ERROR', status: 500 }, 500) });
    await userEvent.click(screen.getByRole('switch', { name: 'Pinyinni koʻrsatish' }));
    expect(await screen.findByText('Kutilmagan xatolik yuz berdi.')).toBeInTheDocument();
  });

  it('changes the password and reports a wrong current password', async () => {
    let n = 0;
    await openProfile({
      'PUT /api/v1/me/password': () => {
        n += 1;
        return n === 1 ? jsonResponse({ code: 'WRONG_CURRENT_PASSWORD', status: 400 }, 400) : jsonResponse(authResponse(makeUser(), 'access-2'));
      },
    });
    const section = screen.getByRole('region', { name: 'Xavfsizlik' });
    await userEvent.type(within(section).getByLabelText('Joriy parol'), 'Eski12345');
    await userEvent.type(within(section).getByLabelText('Yangi parol'), 'Yangi2025x');
    await userEvent.click(within(section).getByRole('button', { name: 'Parolni oʻzgartirish' }));
    expect(await within(section).findByRole('alert')).toHaveTextContent('Joriy parol notoʻgʻri.');

    await userEvent.click(within(section).getByRole('button', { name: 'Parolni oʻzgartirish' }));
    expect(await within(section).findByText(/Parol oʻzgartirildi/)).toBeInTheDocument();
    expect(within(section).getByLabelText('Joriy parol')).toHaveValue('');
  });
});
