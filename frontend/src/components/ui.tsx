import type { ReactNode } from 'react';
import { uz } from '../i18n/uz';
import { errorMessage } from '../i18n/uz';
import { ApiError } from '../lib/api';

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-xl2 border border-border bg-surface p-5 shadow-card ${className}`}>{children}</section>;
}

export function PageHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <header className="mb-5">
      <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
      {subtitle && <p className="mt-1 text-muted">{subtitle}</p>}
    </header>
  );
}

export function Spinner({ label = uz.common.loading }: { label?: string }) {
  return (
    <div role="status" className="flex items-center gap-3 py-8 text-muted">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-border border-t-brand" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const code = error instanceof ApiError ? error.code : undefined;
  return (
    <div role="alert" className="rounded-xl2 border border-brand/30 bg-brand/5 p-5">
      <p className="font-medium">{errorMessage(code)}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 rounded-full bg-brand px-4 py-2 text-sm font-semibold text-brand-fg"
        >
          {uz.common.retry}
        </button>
      )}
    </div>
  );
}

export function ComingSoon({ title, description, phase }: { title: string; description: string; phase: number }) {
  return (
    <div className="animate-in">
      <PageHeader title={title} />
      <Card>
        <p className="leading-relaxed">{description}</p>
        <p className="mt-4 inline-flex rounded-full bg-surface-2 px-3 py-1 text-sm text-muted">
          {uz.common.comingIn(phase)}
        </p>
      </Card>
    </div>
  );
}
