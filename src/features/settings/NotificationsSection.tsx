// client/src/features/settings/NotificationsSection.tsx — cài đặt âm thanh tin nhắn mới và thông báo trình duyệt.
import { Bell, Volume2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { vi } from '../../i18n/vi';
import {
  playMessageChime,
  readNotificationPrefs,
  saveNotificationPrefs,
  type NotificationPrefs,
} from '../../lib/sound/notify-sound';
import { useUiStore } from '../../stores/ui.store';

export function NotificationsSection() {
  const [prefs, setPrefs] = useState<NotificationPrefs>(() => readNotificationPrefs());
  const pushToast = useUiStore((s) => s.pushToast);

  const update = (next: NotificationPrefs) => {
    setPrefs(next);
    saveNotificationPrefs(next);
  };

  const onToggleDesktop = async (checked: boolean) => {
    if (!checked) {
      update({ ...prefs, desktopEnabled: false });
      return;
    }
    if (typeof Notification === 'undefined') {
      pushToast('warning', vi.settings.notifications.desktopUnsupported);
      return;
    }
    if (Notification.permission === 'denied') {
      pushToast('warning', vi.settings.notifications.desktopDenied);
      return;
    }
    const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (perm === 'granted') {
      update({ ...prefs, desktopEnabled: true });
    } else {
      pushToast('warning', vi.settings.notifications.desktopDenied);
    }
  };

  return (
    <section aria-labelledby="settings-notifications-heading" className="flex max-w-xl flex-col gap-5">
      <div>
        <h2 id="settings-notifications-heading" className="mb-1 text-xl font-semibold">
          {vi.settings.notifications.title}
        </h2>
        <p className="text-sm text-text-secondary">{vi.settings.notifications.hint}</p>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface-2/60 p-4">
        <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-surface p-3.5">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
              <Volume2 size={18} aria-hidden="true" />
            </span>
            <div>
              <label htmlFor="notify-sound-toggle" className="block cursor-pointer text-sm font-medium text-text">
                {vi.settings.notifications.soundLabel}
              </label>
              <p className="text-xs text-text-secondary">{vi.settings.notifications.soundHint}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                playMessageChime();
              }}
            >
              {vi.settings.notifications.testSound}
            </Button>
            <input
              id="notify-sound-toggle"
              type="checkbox"
              checked={prefs.soundEnabled}
              onChange={(e) => {
                update({ ...prefs, soundEnabled: e.target.checked });
              }}
              className="h-5 w-5 accent-primary"
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-surface p-3.5">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
              <Bell size={18} aria-hidden="true" />
            </span>
            <div>
              <label htmlFor="notify-desktop-toggle" className="block cursor-pointer text-sm font-medium text-text">
                {vi.settings.notifications.desktopLabel}
              </label>
              <p className="text-xs text-text-secondary">{vi.settings.notifications.desktopHint}</p>
            </div>
          </div>
          <input
            id="notify-desktop-toggle"
            type="checkbox"
            checked={prefs.desktopEnabled}
            onChange={(e) => {
              void onToggleDesktop(e.target.checked);
            }}
            className="h-5 w-5 shrink-0 accent-primary"
          />
        </div>
      </div>
    </section>
  );
}
