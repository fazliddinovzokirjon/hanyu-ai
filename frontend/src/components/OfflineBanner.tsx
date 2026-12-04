import { useOnlineStatus } from '../lib/useOnlineStatus';
import { uz } from '../i18n/uz';
import { Icon } from './Icon';

export function OfflineBanner() {
  const online = useOnlineStatus();
  if (online) return null;
  return (
    <div role="status" className="flex items-center gap-2 bg-warn/15 px-4 py-2 text-sm text-fg">
      <Icon name="wifiOff" className="h-4 w-4 text-warn" />
      {uz.common.offline}
    </div>
  );
}
