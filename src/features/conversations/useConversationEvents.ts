// client/src/features/conversations/useConversationEvents.ts — event hội thoại → cache TanStack Query:
// - conversation:member_added { conversationId, userIds, addedBy }: mình được thêm → tải lại danh sách (nhóm mới);
//   người khác → tải lại Q['conversation', id] và danh sách.
// - conversation:member_removed { conversationId, userId, removedBy }: mình bị xóa → bỏ khỏi danh sách (phòng đang
//   mở tự hiện modal); người khác → tải lại Q['conversation', id] và danh sách.
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { EVENTS } from '../../lib/api/contract';
import { socket } from '../../lib/socket/socket';
import { useAuthStore } from '../../stores/auth.store';
import { dropFromList } from './cache';
import { conversationKeys } from './conversations.api';

export function useConversationEvents(): void {
  const queryClient = useQueryClient();
  const meId = useAuthStore((s) => s.user?.id ?? '');

  useEffect(() => {
    const refresh = (conversationId: string) => {
      void queryClient.invalidateQueries({ queryKey: conversationKeys.one(conversationId) });
      void queryClient.invalidateQueries({ queryKey: conversationKeys.list, exact: true });
    };
    const onAdded = (p: { conversationId: string; userIds: string[] }) => {
      refresh(p.conversationId);
    };
    const onRemoved = (p: { conversationId: string; userId: string }) => {
      if (p.userId === meId) {
        void dropFromList(queryClient, p.conversationId);
        return;
      }
      refresh(p.conversationId);
    };
    socket.on(EVENTS.CONVERSATION_MEMBER_ADDED, onAdded);
    socket.on(EVENTS.CONVERSATION_MEMBER_REMOVED, onRemoved);
    return () => {
      socket.off(EVENTS.CONVERSATION_MEMBER_ADDED, onAdded);
      socket.off(EVENTS.CONVERSATION_MEMBER_REMOVED, onRemoved);
    };
  }, [queryClient, meId]);
}
