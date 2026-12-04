import { useEffect, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { uz } from '../i18n/uz';
import { Icon } from './Icon';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** Service-worker update/offline-ready toasts and the (Chromium) install prompt. */
export function PwaPrompts() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW();
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const toast = 'fixed inset-x-4 md:left-60 bottom-24 z-40 mx-auto max-w-md rounded-xl2 border border-border bg-surface p-4 shadow-card md:bottom-6';

  if (needRefresh) {
    return (
      <div role="status" className={toast}>
        <p className="font-medium">{uz.pwa.updateAvailable}</p>
        <div className="mt-3 flex gap-2">
          <button className="rounded-full bg-brand px-4 py-2 text-sm font-semibold text-brand-fg" onClick={() => updateServiceWorker(true)}>
            {uz.pwa.update}
          </button>
          <button className="rounded-full px-4 py-2 text-sm text-muted" onClick={() => setNeedRefresh(false)}>
            {uz.pwa.dismiss}
          </button>
        </div>
      </div>
    );
  }

  if (installEvent) {
    return (
      <div role="status" className={toast}>
        <p className="text-sm">{uz.pwa.installHint}</p>
        <div className="mt-3 flex gap-2">
          <button
            className="inline-flex items-center gap-2 rounded-full bg-brand px-4 py-2 text-sm font-semibold text-brand-fg"
            onClick={async () => {
              await installEvent.prompt();
              setInstallEvent(null);
            }}
          >
            <Icon name="download" className="h-4 w-4" />
            {uz.pwa.install}
          </button>
          <button className="rounded-full px-4 py-2 text-sm text-muted" onClick={() => setInstallEvent(null)}>
            {uz.pwa.dismiss}
          </button>
        </div>
      </div>
    );
  }

  if (offlineReady) {
    return (
      <div role="status" className={toast}>
        <p className="text-sm">{uz.pwa.offlineReady}</p>
        <button className="mt-2 text-sm text-muted underline" onClick={() => setOfflineReady(false)}>
          {uz.pwa.dismiss}
        </button>
      </div>
    );
  }
  return null;
}
