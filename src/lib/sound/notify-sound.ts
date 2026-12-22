// client/src/lib/sound/notify-sound.ts — lưu cài đặt âm thanh/thông báo tin nhắn và phát tiếng chuông nhẹ bằng Web Audio API.
export interface NotificationPrefs {
  soundEnabled: boolean;
  desktopEnabled: boolean;
}

export const NOTIFICATION_STORAGE_KEY = 'hustalo.notifications';

const DEFAULTS: NotificationPrefs = {
  soundEnabled: true,
  desktopEnabled: false,
};

export function readNotificationPrefs(): NotificationPrefs {
  try {
    const raw = localStorage.getItem(NOTIFICATION_STORAGE_KEY);
    if (!raw) return DEFAULTS;
    const parsed = JSON.parse(raw) as Partial<NotificationPrefs>;
    return {
      soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : DEFAULTS.soundEnabled,
      desktopEnabled: typeof parsed.desktopEnabled === 'boolean' ? parsed.desktopEnabled : DEFAULTS.desktopEnabled,
    };
  } catch {
    return DEFAULTS;
  }
}

export function saveNotificationPrefs(prefs: NotificationPrefs): void {
  try {
    localStorage.setItem(NOTIFICATION_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Bỏ qua nếu localStorage bị chặn.
  }
}

/** Phát âm báo 2 nốt nhẹ bằng Web Audio API (không cần file âm thanh ngoài). */
export function playMessageChime(): void {
  try {
    if (typeof AudioContext === 'undefined') return;
    const ctx = new AudioContext();
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.12, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    gain.connect(ctx.destination);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(784, now);
    osc.frequency.setValueAtTime(1046.5, now + 0.09);
    osc.connect(gain);
    osc.start(now);
    osc.stop(now + 0.3);
    osc.onended = () => {
      void ctx.close().catch(() => undefined);
    };
  } catch {
    // Trình duyệt chặn autoplay hoặc không hỗ trợ Web Audio API.
  }
}

export function notifyIncomingMessage(senderName: string, preview: string, inCurrentRoom: boolean): void {
  const prefs = readNotificationPrefs();
  const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
  if (prefs.soundEnabled && (!inCurrentRoom || hidden)) {
    playMessageChime();
  }
  if (prefs.desktopEnabled && hidden && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      new Notification(senderName, { body: preview || 'Tin nhắn mới', silent: true });
    } catch {
      // Bỏ qua nếu môi trường chặn Notification constructor.
    }
  }
}
