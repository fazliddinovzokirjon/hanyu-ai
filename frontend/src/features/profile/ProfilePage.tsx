import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Card, PageHeader } from '../../components/ui';
import { FormAlert, PasswordField, PrimaryButton, SaveStatus, SelectField, TextField, Toggle } from '../../components/form';
import { Icon } from '../../components/Icon';
import { errorMessage, uz } from '../../i18n/uz';
import { ApiError } from '../../lib/api';
import { saveThemePreference } from '../../lib/theme';
import type { DailyGoal, LearningGoal, Me, ServerTheme, Settings, UpdateDailyGoal, Weekday } from '../../lib/types';
import { allTimezones, formatDateUz, isPasswordValid, serverFieldErrors } from '../../lib/validation';
import { authApi } from '../auth/authApi';
import { useAuth, useCurrentUser } from '../auth/AuthContext';

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

/** Runs a save request, keeps status for the inline indicator and updates the cached user. */
function useSave() {
  const { setUser } = useAuth();
  const [state, setState] = useState<SaveState>('idle');
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function run(request: () => Promise<Me>) {
    setState('saving');
    setError(null);
    setFieldErrors({});
    try {
      setUser(await request());
      setState('saved');
    } catch (e) {
      setFieldErrors(serverFieldErrors(e));
      setError(errorMessage(e instanceof ApiError ? e.code : undefined));
      setState('error');
    }
  }
  return { state, error, fieldErrors, run };
}

function Section({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <Card>
      <section id={id} aria-labelledby={`${id ?? title}-h`} className="scroll-mt-6">
        <h2 id={`${id ?? title}-h`} className="text-lg font-semibold">
          {title}
        </h2>
        <div className="mt-4">{children}</div>
      </section>
    </Card>
  );
}

export function ProfilePage() {
  const user = useCurrentUser();
  const location = useLocation();

  useEffect(() => {
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, [location.hash]);

  return (
    <div className="animate-in space-y-5">
      <PageHeader title={uz.profile.title} />
      <AccountSummary user={user} />
      <ProfileForm user={user} />
      <DailyGoalForm goal={user.dailyGoal} />
      <RemindersForm settings={user.settings} timezone={user.profile.timezone} />
      <LearningSettingsForm settings={user.settings} />
      <SecuritySection />
      <Card>
        <h2 className="text-lg font-semibold">{uz.profile.about}</h2>
        <p className="mt-2 text-muted">
          {uz.app.name} — {uz.app.tagline}. {uz.profile.version}: {__APP_VERSION__}
        </p>
      </Card>
    </div>
  );
}

function AccountSummary({ user }: { user: Me }) {
  const since = formatDateUz(user.createdAt, user.profile.timezone);
  return (
    <Card>
      <div className="flex items-center gap-4">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-brand/10 text-2xl font-bold text-brand">
          {[...user.profile.displayName][0]?.toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="truncate text-lg font-semibold">{user.profile.displayName}</p>
          <p className="truncate text-sm text-muted">{user.email}</p>
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-xl bg-surface-2 p-3">
          <dt className="text-muted">{uz.profile.level}</dt>
          <dd className="mt-0.5 font-semibold">
            {user.profile.currentLevel.code} · {user.profile.currentLevel.titleUz}
          </dd>
        </div>
        <div className="rounded-xl bg-surface-2 p-3">
          <dt className="text-muted">{uz.profile.account}</dt>
          <dd className="mt-0.5 font-semibold">{uz.profile.memberSince(since)}</dd>
        </div>
      </dl>
    </Card>
  );
}

function ProfileForm({ user }: { user: Me }) {
  const [displayName, setDisplayName] = useState(user.profile.displayName);
  const [learningGoal, setLearningGoal] = useState<LearningGoal>(user.profile.learningGoal);
  const [timezone, setTimezone] = useState(user.profile.timezone);
  const zones = useMemo(() => {
    const all = allTimezones();
    return all.includes(timezone) ? all : [timezone, ...all];
  }, [timezone]);
  const save = useSave();
  const nameError = !displayName.trim() ? uz.fields.required : save.fieldErrors.displayName;

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!displayName.trim()) return;
    void save.run(() =>
      authApi.updateProfile({ displayName: displayName.trim(), interfaceLanguage: 'uz', timezone, learningGoal }),
    );
  }

  return (
    <Section id="personal" title={uz.profile.personal}>
      <form className="space-y-4" onSubmit={onSubmit} noValidate>
        <TextField
          label={uz.auth.displayName}
          maxLength={60}
          autoComplete="given-name"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          error={nameError}
        />
        <SelectField
          label={uz.auth.learningGoal}
          value={learningGoal}
          onChange={(e) => setLearningGoal(e.target.value as LearningGoal)}
        >
          {(Object.keys(uz.goals) as LearningGoal[]).map((g) => (
            <option key={g} value={g}>
              {uz.goals[g]}
            </option>
          ))}
        </SelectField>
        <h3 className="pt-2 font-semibold">{uz.profile.languageAndTime}</h3>
        <SelectField label={uz.profile.interfaceLanguage} value="uz" disabled hint={uz.profile.interfaceLanguageNote}>
          <option value="uz">{uz.profile.uzbek}</option>
        </SelectField>
        <SelectField
          label={uz.profile.timezone}
          value={timezone}
          onChange={(e) => setTimezone(e.target.value)}
          hint={save.fieldErrors.timezone ?? uz.profile.timezoneNote}
        >
          {zones.map((z) => (
            <option key={z} value={z}>
              {z.replace(/_/g, ' ')}
            </option>
          ))}
        </SelectField>
        <div className="flex flex-wrap items-center gap-3">
          <PrimaryButton type="submit" busy={save.state === 'saving'}>
            {uz.profile.save}
          </PrimaryButton>
          <SaveStatus state={save.state} error={save.error} />
        </div>
      </form>
    </Section>
  );
}

const GOAL_KEYS = [
  'vocabularyMinutes',
  'pronunciationMinutes',
  'listeningMinutes',
  'speakingMinutes',
  'conversationMinutes',
] as const;

function Stepper({
  label,
  value,
  onChange,
  min,
  max,
  step,
  unit,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step: number;
  unit: string;
}) {
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  return (
    <div className="flex min-h-[52px] items-center justify-between gap-3">
      <span>{label}</span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label={uz.profile.decrease(label)}
          onClick={() => onChange(clamp(value - step))}
          disabled={value <= min}
          className="h-11 w-11 rounded-full border border-border text-lg disabled:opacity-40"
        >
          −
        </button>
        <span className="w-20 text-center tabular-nums" aria-live="polite">
          {value} {unit}
        </span>
        <button
          type="button"
          aria-label={uz.profile.increase(label)}
          onClick={() => onChange(clamp(value + step))}
          disabled={value >= max}
          className="h-11 w-11 rounded-full border border-border text-lg disabled:opacity-40"
        >
          +
        </button>
      </div>
    </div>
  );
}

function DailyGoalForm({ goal }: { goal: DailyGoal }) {
  const [draft, setDraft] = useState<UpdateDailyGoal>({
    vocabularyMinutes: goal.vocabularyMinutes,
    pronunciationMinutes: goal.pronunciationMinutes,
    listeningMinutes: goal.listeningMinutes,
    speakingMinutes: goal.speakingMinutes,
    conversationMinutes: goal.conversationMinutes,
    newWordsPerDay: goal.newWordsPerDay,
  });
  const save = useSave();
  const total = GOAL_KEYS.reduce((sum, k) => sum + draft[k], 0);
  const totalValid = total >= 5 && total <= 300;

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!totalValid) return;
    void save.run(() => authApi.updateDailyGoal(draft));
  }

  return (
    <Section id="daily-goal" title={uz.profile.dailyGoal}>
      <form onSubmit={onSubmit} noValidate>
        <div className="divide-y divide-border">
          {GOAL_KEYS.map((k) => (
            <Stepper
              key={k}
              label={uz.profile.goalLabels[k]}
              value={draft[k]}
              min={0}
              max={120}
              step={5}
              unit="daq"
              onChange={(v) => setDraft((d) => ({ ...d, [k]: v }))}
            />
          ))}
          <Stepper
            label={uz.profile.newWordsPerDay}
            value={draft.newWordsPerDay}
            min={0}
            max={50}
            step={1}
            unit="ta"
            onChange={(v) => setDraft((d) => ({ ...d, newWordsPerDay: v }))}
          />
        </div>
        <p className="mt-3 flex justify-between border-t border-border pt-3 font-semibold">
          <span>{uz.profile.total}</span>
          <span className={totalValid ? '' : 'text-brand'}>{uz.common.minutes(total)}</span>
        </p>
        {!totalValid && (
          <p role="alert" className="mt-1 text-sm text-brand">
            {uz.profile.totalRange}
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <PrimaryButton type="submit" busy={save.state === 'saving'} disabled={!totalValid}>
            {uz.profile.save}
          </PrimaryButton>
          <SaveStatus state={save.state} error={save.error} />
        </div>
      </form>
    </Section>
  );
}

const WEEKDAYS = Object.keys(uz.weekdays) as Weekday[];

function RemindersForm({ settings, timezone }: { settings: Settings; timezone: string }) {
  const [enabled, setEnabled] = useState(settings.remindersEnabled);
  const [time, setTime] = useState(settings.reminderTime);
  const [days, setDays] = useState<Weekday[]>(settings.reminderDays);
  const save = useSave();
  const daysMissing = enabled && days.length === 0;

  function toggleDay(d: Weekday) {
    setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]));
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (daysMissing || !/^\d{2}:\d{2}$/.test(time)) return;
    void save.run(() =>
      authApi.updateSettings({ ...settings, remindersEnabled: enabled, reminderTime: time, reminderDays: days }),
    );
  }

  return (
    <Section id="reminders" title={uz.profile.reminders}>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <Toggle label={uz.profile.remindersEnabled} checked={enabled} onChange={setEnabled} />
        <TextField
          label={uz.profile.reminderTime}
          type="time"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          disabled={!enabled}
          hint={`${uz.profile.timezone}: ${timezone.replace(/_/g, ' ')}`}
        />
        <fieldset disabled={!enabled}>
          <legend className="text-sm font-medium">{uz.profile.reminderDays}</legend>
          <div className="mt-2 grid grid-cols-7 gap-1.5">
            {WEEKDAYS.map((d) => {
              const on = days.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  aria-label={uz.weekdays[d].long}
                  onClick={() => toggleDay(d)}
                  className={`h-11 rounded-xl text-sm font-semibold transition disabled:opacity-50 ${
                    on ? 'bg-brand text-brand-fg' : 'bg-surface-2 text-muted'
                  }`}
                >
                  {uz.weekdays[d].short}
                </button>
              );
            })}
          </div>
          {daysMissing && (
            <p role="alert" className="mt-1.5 text-sm text-brand">
              {uz.profile.reminderDaysRequired}
            </p>
          )}
        </fieldset>
        <p className="rounded-xl bg-surface-2 p-3 text-sm text-muted">{uz.profile.remindersNote}</p>
        <div className="flex flex-wrap items-center gap-3">
          <PrimaryButton type="submit" busy={save.state === 'saving'} disabled={daysMissing}>
            {uz.profile.save}
          </PrimaryButton>
          <SaveStatus state={save.state} error={save.error} />
        </div>
      </form>
    </Section>
  );
}

const SPEEDS = [0.5, 0.6, 0.75, 0.9, 1, 1.1, 1.25];
const THEMES: ServerTheme[] = ['SYSTEM', 'LIGHT', 'DARK'];

function LearningSettingsForm({ settings }: { settings: Settings }) {
  const save = useSave();

  function update(patch: Partial<Settings>) {
    if (patch.theme) saveThemePreference(patch.theme.toLowerCase() as 'system' | 'light' | 'dark');
    void save.run(() => authApi.updateSettings({ ...settings, ...patch }));
  }

  return (
    <Section id="learning" title={uz.profile.learning}>
      <div className="space-y-4">
        <SelectField
          label={uz.profile.audioSpeed}
          value={String(settings.audioSpeed)}
          onChange={(e) => update({ audioSpeed: Number(e.target.value) })}
        >
          {SPEEDS.map((s) => (
            <option key={s} value={String(s)}>
              {s}×
            </option>
          ))}
        </SelectField>
        <Toggle label={uz.profile.showPinyin} checked={settings.showPinyin} onChange={(v) => update({ showPinyin: v })} />
        <div>
          <p className="text-sm font-medium" id="theme-label">
            {uz.profile.appearance}
          </p>
          <div role="radiogroup" aria-labelledby="theme-label" className="mt-2 grid grid-cols-3 gap-2 rounded-2xl bg-surface-2 p-1">
            {THEMES.map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={settings.theme === t}
                onClick={() => update({ theme: t })}
                className={`min-h-[44px] rounded-xl text-sm font-medium transition ${
                  settings.theme === t ? 'bg-surface text-fg shadow-card' : 'text-muted'
                }`}
              >
                {uz.profile.theme[t.toLowerCase() as 'system' | 'light' | 'dark']}
              </button>
            ))}
          </div>
        </div>
        <SaveStatus state={save.state} error={save.error} />
      </div>
    </Section>
  );
}

function SecuritySection() {
  const { logout, logoutAll, setUser } = useAuth();
  const navigate = useNavigate();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [newError, setNewError] = useState<string | undefined>();

  async function onChangePassword(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    if (!isPasswordValid(next)) {
      setNewError(uz.fields.password);
      return;
    }
    setNewError(undefined);
    setBusy(true);
    try {
      setUser(await authApi.changePassword(current, next));
      setCurrent('');
      setNext('');
      setMessage({ ok: true, text: uz.profile.passwordChanged });
    } catch (err) {
      setMessage({ ok: false, text: errorMessage(err instanceof ApiError ? err.code : undefined) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section id="security" title={uz.profile.security}>
      <form className="space-y-4" onSubmit={onChangePassword} noValidate>
        <h3 className="font-semibold">{uz.profile.changePassword}</h3>
        {message && !message.ok && <FormAlert message={message.text} />}
        {message?.ok && (
          <p role="status" className="rounded-xl bg-jade/10 px-4 py-3 text-sm text-jade">
            {message.text}
          </p>
        )}
        <PasswordField
          label={uz.auth.currentPassword}
          autoComplete="current-password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
        />
        <PasswordField
          label={uz.auth.newPassword}
          autoComplete="new-password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          error={newError}
        />
        <PrimaryButton type="submit" busy={busy} disabled={!current || !next}>
          {uz.profile.changePassword}
        </PrimaryButton>
      </form>
      <div className="mt-6 flex flex-col gap-2 border-t border-border pt-4 sm:flex-row">
        <button
          type="button"
          onClick={async () => {
            await logout();
            navigate('/login', { replace: true });
          }}
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full border border-border px-5 font-semibold"
        >
          <Icon name="logout" className="h-5 w-5" />
          {uz.profile.logout}
        </button>
        <button
          type="button"
          onClick={async () => {
            if (!window.confirm(uz.profile.logoutAllConfirm)) return;
            try {
              await logoutAll();
              navigate('/login', { replace: true });
            } catch (err) {
              setMessage({ ok: false, text: errorMessage(err instanceof ApiError ? err.code : undefined) });
            }
          }}
          className="inline-flex min-h-[48px] items-center justify-center rounded-full px-5 font-semibold text-brand"
        >
          {uz.profile.logoutAll}
        </button>
      </div>
    </Section>
  );
}
