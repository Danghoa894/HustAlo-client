// client/src/features/friends/friends-runtime.ts — `friend:request` (gửi tới người nhận) và `friend:accepted` (gửi tới
// người đã mời) → tải lại Q['friends', …] + toast. Payload là document Friendship chưa populate (không có tên).
import type { QueryClient } from '@tanstack/react-query';
import { vi } from '../../i18n/vi';
import { EVENTS } from '../../lib/api/contract';
import { refId } from '../../lib/api/mappers';
import { socket } from '../../lib/socket/socket';
import { useUiStore } from '../../stores/ui.store';
import { friendKeys, type SentRequests } from './friends.api';

export function startFriendsRuntime({ queryClient }: { queryClient: QueryClient }): () => void {
  const onRequest = () => {
    void queryClient.invalidateQueries({ queryKey: friendKeys.requests });
    useUiStore.getState().pushToast('success', vi.friends.incoming);
  };
  const onAccepted = (raw: { addresseeId?: unknown }) => {
    const userId = refId(raw.addresseeId);
    queryClient.setQueryData<SentRequests>(friendKeys.sent, (prev) => {
      if (!prev?.[userId]) return prev;
      const next = { ...prev };
      delete next[userId];
      return next;
    });
    void queryClient.invalidateQueries({ queryKey: friendKeys.list });
    useUiStore.getState().pushToast('success', vi.friends.acceptedByOther);
  };
  socket.on(EVENTS.FRIEND_REQUEST, onRequest);
  socket.on(EVENTS.FRIEND_ACCEPTED, onAccepted);
  return () => {
    socket.off(EVENTS.FRIEND_REQUEST, onRequest);
    socket.off(EVENTS.FRIEND_ACCEPTED, onAccepted);
  };
}
