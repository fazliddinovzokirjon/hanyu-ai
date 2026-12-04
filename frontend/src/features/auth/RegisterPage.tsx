import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FormAlert, PasswordField, PrimaryButton, SelectField, TextField } from '../../components/form';
import { Icon } from '../../components/Icon';
import { uz } from '../../i18n/uz';
import type { LearningGoal } from '../../lib/types';
import { detectTimezone, isEmailValid, isPasswordValid, passwordChecks, serverFieldErrors } from '../../lib/validation';
import { useAuth } from './AuthContext';
import { authErrorMessage } from './LoginPage';

const GOALS = Object.keys(uz.goals) as LearningGoal[];
type Errors = Partial<Record<'displayName' | 'email' | 'password', string>>;

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const timezone = useMemo(detectTimezone, []);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [learningGoal, setLearningGoal] = useState<LearningGoal>('LIVE_IN_CHINA');
  const [errors, setErrors] = useState<Errors>({});
  const [alert, setAlert] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const checks = passwordChecks(password);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const next: Errors = {};
    if (!displayName.trim()) next.displayName = uz.fields.required;
    else if (displayName.trim().length > 60) next.displayName = uz.fields.tooLong;
    if (!email.trim()) next.email = uz.fields.required;
    else if (!isEmailValid(email)) next.email = uz.fields.email;
    if (!isPasswordValid(password)) next.password = uz.fields.password;
    setErrors(next);
    setAlert(null);
    if (Object.keys(next).length) return;

    setBusy(true);
    try {
      await register({ displayName: displayName.trim(), email: email.trim(), password, learningGoal, timezone });
      navigate('/', { replace: true });
    } catch (err) {
      const fields = serverFieldErrors(err);
      if (Object.keys(fields).length) setErrors(fields);
      setAlert(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const rule = (ok: boolean, text: string) => (
    <li className={`flex items-center gap-1.5 ${ok ? 'text-jade' : 'text-muted'}`}>
      <Icon name="check" className={`h-4 w-4 ${ok ? '' : 'opacity-30'}`} />
      {text}
    </li>
  );

  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">{uz.auth.registerTitle}</h1>
      <p className="mt-1 text-muted">{uz.auth.registerSubtitle}</p>
      <form className="mt-6 space-y-4" onSubmit={onSubmit} noValidate>
        <FormAlert message={alert} />
        <TextField
          label={uz.auth.displayName}
          autoComplete="given-name"
          maxLength={60}
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          error={errors.displayName}
          hint={uz.auth.displayNameHint}
        />
        <TextField
          label={uz.auth.email}
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={errors.email}
        />
        <PasswordField
          label={uz.auth.password}
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
          hint={
            <ul className="space-y-0.5" aria-label={uz.fields.password}>
              {rule(checks.length, uz.auth.passwordRules.length)}
              {rule(checks.letter, uz.auth.passwordRules.letter)}
              {rule(checks.digit, uz.auth.passwordRules.digit)}
            </ul>
          }
        />
        <SelectField
          label={uz.auth.learningGoal}
          value={learningGoal}
          onChange={(e) => setLearningGoal(e.target.value as LearningGoal)}
          hint={timezone ? uz.auth.timezoneDetected(timezone) : undefined}
        >
          {GOALS.map((g) => (
            <option key={g} value={g}>
              {uz.goals[g]}
            </option>
          ))}
        </SelectField>
        <PrimaryButton type="submit" busy={busy} className="w-full">
          {busy ? uz.auth.submitting : uz.auth.submitRegister}
        </PrimaryButton>
      </form>
      <p className="mt-6 text-center text-sm">
        {uz.auth.haveAccount}{' '}
        <Link to="/login" className="font-semibold text-brand">
          {uz.auth.toLogin}
        </Link>
      </p>
    </>
  );
}
