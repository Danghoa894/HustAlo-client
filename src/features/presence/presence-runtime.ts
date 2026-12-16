// client/src/features/presence/presence-runtime.ts — presence + typing realtime suốt phiên:
// - `presence:list` { onlineUserIds } (server gửi ngay khi kết nối) → danh sách online đầy đủ;
//   `presence:online` { userId } / `presence:offline` { userId, lastSeenAt } → cập nhật từng người.
// - `typing:start` / `typing:stop` { conversationId, userId } → S.typing.
// - Mất kết nối → presence chưa biết tới khi nhận danh sách mới.
import { EVENTS } from '../../lib/api/contract';
import { socket } from '../../lib/socket/socket';
import { usePresenceStore } from '../../stores/presence.store';
import { useTypingStore } from '../../stores/typing.store';

interface TypingPayload {
  conversationId: string;
  userId: string;
}

export function startPresenceRuntime(): () => void {
  const presence = usePresenceStore.getState;
  const onList = (p: { onlineUserIds?: string[] }) => {
    presence().applyOnlineList(p.onlineUserIds ?? []);
  };
  const onOnline = (p: { userId: string }) => {
    const prev = presence().users[p.userId];
    presence().applyUpdate({ userId: p.userId, status: 'ONLINE', lastSeenAt: prev?.lastSeenAt ?? null });
  };
  const onOffline = (p: { userId: string; lastSeenAt?: string }) => {
    presence().applyUpdate({ userId: p.userId, status: 'OFFLINE', lastSeenAt: p.lastSeenAt ?? null });
  };
  const onTypingStart = (p: TypingPayload) => {
    useTypingStore.getState().setTyping(p.conversationId, p.userId, true);
  };
  const onTypingStop = (p: TypingPayload) => {
    useTypingStore.getState().setTyping(p.conversationId, p.userId, false);
  };
  const onDisconnect = () => {
    usePresenceStore.setState({ ready: false });
    useTypingStore.getState().reset();
  };
  socket.on(EVENTS.PRESENCE_LIST, onList);
  socket.on(EVENTS.PRESENCE_ONLINE, onOnline);
  socket.on(EVENTS.PRESENCE_OFFLINE, onOffline);
  socket.on(EVENTS.TYPING_START, onTypingStart);
  socket.on(EVENTS.TYPING_STOP, onTypingStop);
  socket.on('disconnect', onDisconnect);
  return () => {
    socket.off(EVENTS.PRESENCE_LIST, onList);
    socket.off(EVENTS.PRESENCE_ONLINE, onOnline);
    socket.off(EVENTS.PRESENCE_OFFLINE, onOffline);
    socket.off(EVENTS.TYPING_START, onTypingStart);
    socket.off(EVENTS.TYPING_STOP, onTypingStop);
    socket.off('disconnect', onDisconnect);
    usePresenceStore.getState().reset();
    useTypingStore.getState().reset();
  };
}
