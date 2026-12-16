// client/src/features/presence/usePresence.ts — đọc trạng thái online của một user từ S.presence. Chưa nhận danh sách
// online (đang kết nối lại) → null (không chấm online). Offline mà chưa nhận presence:offline trong phiên → dùng
// `fallbackLastSeenAt` (lastSeenAt từ dữ liệu REST của user).
import type { PresenceEntry } from '../../lib/api/contract';
import { usePresenceStore } from '../../stores/presence.store';

export function usePresence(
  userId: string | undefined,
  fallbackLastSeenAt: string | null = null,
): PresenceEntry | null {
  const entry = usePresenceStore((s) => (userId ? s.users[userId] : undefined));
  const ready = usePresenceStore((s) => s.ready);
  if (!userId || !ready) return null;
  if (entry?.status === 'ONLINE') return entry;
  return { userId, status: 'OFFLINE', lastSeenAt: entry?.lastSeenAt ?? fallbackLastSeenAt };
}
