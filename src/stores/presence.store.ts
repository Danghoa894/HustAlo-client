// client/src/stores/presence.store.ts — S.presence: ai đang online (server gửi `presence:list` khi kết nối, rồi
// `presence:online` / `presence:offline` cho mọi client). `ready` = đã nhận danh sách đầu tiên của kết nối hiện tại;
// chưa ready → coi như không biết (ẩn chấm online).
import type { PresenceEntry } from '../lib/api/contract';
import { create } from 'zustand';

interface PresenceState {
  users: Record<string, PresenceEntry>;
  ready: boolean;
  /** Danh sách đầy đủ người đang online: người không có trong danh sách → OFFLINE (giữ lastSeenAt đã biết). */
  applyOnlineList: (onlineUserIds: readonly string[]) => void;
  applyUpdate: (entry: PresenceEntry) => void;
  reset: () => void;
}

export const usePresenceStore = create<PresenceState>((set) => ({
  users: {},
  ready: false,
  applyOnlineList: (onlineUserIds) => {
    set((s) => {
      const online = new Set(onlineUserIds);
      const users: Record<string, PresenceEntry> = {};
      for (const [id, e] of Object.entries(s.users)) {
        if (!online.has(id)) users[id] = { ...e, status: 'OFFLINE' };
      }
      for (const id of online)
        users[id] = { userId: id, status: 'ONLINE', lastSeenAt: s.users[id]?.lastSeenAt ?? null };
      return { users, ready: true };
    });
  },
  applyUpdate: (entry) => {
    set((s) => ({ users: { ...s.users, [entry.userId]: entry } }));
  },
  reset: () => {
    set({ users: {}, ready: false });
  },
}));
