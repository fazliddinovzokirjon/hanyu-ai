import { useId, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { uz } from '../i18n/uz';
import { Icon } from './Icon';

const inputCls =
  'mt-1.5 block w-full min-h-[48px] rounded-xl border bg-surface px-4 text-base text-fg placeholder:text-muted/70 ' +
  'outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20 disabled:opacity-60';

interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  label: string;
  error?: string;
  hint?: ReactNode;
}

export function TextField({ label, error, hint, className = '', ...input }: FieldProps) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : hint ? `${id}-hint` : undefined}
        className={`${inputCls} ${error ? 'border-brand' : 'border-border'}`}
        {...input}
      />
      {error ? (
        <p id={`${id}-err`} className="mt-1.5 text-sm text-brand">
          {error}
        </p>
      ) : hint ? (
        <div id={`${id}-hint`} className="mt-1.5 text-sm text-muted">
          {hint}
        </div>
      ) : null}
    </div>
  );
}

export function PasswordField(props: FieldProps) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <TextField {...props} type={visible ? 'text' : 'password'} className={`${props.className ?? ''}`} />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        className="absolute right-1.5 top-[31px] flex h-11 w-11 items-center justify-center rounded-lg text-muted hover:text-fg"
        aria-label={visible ? uz.auth.hidePassword : uz.auth.showPassword}
        aria-pressed={visible}
      >
        <Icon name={visible ? 'eyeOff' : 'eye'} className="h-5 w-5" />
      </button>
    </div>
  );
}

export function SelectField({
  label,
  hint,
  children,
  ...select
}: { label: string; hint?: ReactNode; children: ReactNode } & React.SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <select id={id} className={`${inputCls} border-border`} {...select}>
        {children}
      </select>
      {hint && <p className="mt-1.5 text-sm text-muted">{hint}</p>}
    </div>
  );
}

export function Toggle({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="flex min-h-[48px] cursor-pointer items-center justify-between gap-4">
      <span>{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative h-7 w-12 shrink-0 rounded-full transition ${checked ? 'bg-brand' : 'bg-border'}`}
      >
        <span
          className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`}
        />
      </button>
    </label>
  );
}

export function PrimaryButton({
  children,
  busy,
  className = '',
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean }) {
  return (
    <button
      {...rest}
      disabled={busy || rest.disabled}
      className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-brand px-6 font-semibold text-brand-fg
                  transition hover:brightness-105 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
    >
      {busy && <span className="h-4 w-4 animate-spin rounded-full border-2 border-brand-fg/40 border-t-brand-fg" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function FormAlert({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div role="alert" className="rounded-xl border border-brand/30 bg-brand/5 px-4 py-3 text-sm">
      {message}
    </div>
  );
}

export function SaveStatus({ state, error }: { state: 'idle' | 'saving' | 'saved' | 'error'; error?: string | null }) {
  if (state === 'saving') return <span className="text-sm text-muted">{uz.profile.saving}</span>;
  if (state === 'saved')
    return (
      <span role="status" className="text-sm font-medium text-jade">
        ✓ {uz.profile.saved}
      </span>
    );
  if (state === 'error' && error)
    return (
      <span role="alert" className="text-sm text-brand">
        {error}
      </span>
    );
  return null;
}
