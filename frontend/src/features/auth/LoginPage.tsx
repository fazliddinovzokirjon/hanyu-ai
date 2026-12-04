import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { FormAlert, PasswordField, PrimaryButton, TextField } from '../../components/form';
import { errorMessage, uz } from '../../i18n/uz';
import { ApiError } from '../../lib/api';
import { isEmailValid } from '../../lib/validation';
import { useAuth } from './AuthContext';

export function authErrorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.code === 'RATE_LIMITED' && e.retryAfterSeconds) return uz.auth.retryIn(e.retryAfterSeconds);
    return errorMessage(e.code);
  }
  return errorMessage(undefined);
}

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [alert, setAlert] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const next: typeof errors = {};
    if (!email.trim()) next.email = uz.fields.required;
    else if (!isEmailValid(email)) next.email = uz.fields.email;
    if (!password) next.password = uz.fields.required;
    setErrors(next);
    setAlert(null);
    if (Object.keys(next).length) return;

    setBusy(true);
    try {
      await login(email.trim(), password);
      const from = (location.state as { from?: string } | null)?.from;
      navigate(from && from.startsWith('/') && !from.startsWith('//') ? from : '/', { replace: true });
    } catch (err) {
      setAlert(authErrorMessage(err));
      setPassword('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">{uz.auth.loginTitle}</h1>
      <p className="mt-1 text-muted">{uz.auth.loginSubtitle}</p>
      <form className="mt-6 space-y-4" onSubmit={onSubmit} noValidate>
        <FormAlert message={alert} />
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
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
        />
        <PrimaryButton type="submit" busy={busy} className="w-full">
          {busy ? uz.auth.submitting : uz.auth.submitLogin}
        </PrimaryButton>
      </form>
      <p className="mt-6 text-center text-sm">
        {uz.auth.noAccount}{' '}
        <Link to="/register" state={location.state} className="font-semibold text-brand">
          {uz.auth.toRegister}
        </Link>
      </p>
    </>
  );
}
