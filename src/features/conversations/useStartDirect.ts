// client/src/features/conversations/useStartDirect.ts — chọn người dùng → POST /conversations/direct { userId }
// (server trả hội thoại DIRECT sẵn có nếu đã tồn tại) → điều hướng. Lỗi → toast theo mã.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { errorMessage } from '../../i18n/errors';
import { ApiError } from '../../lib/api/http';
import { useUiStore } from '../../stores/ui.store';
import { conversationKeys, conversationsApi } from './conversations.api';

export function useStartDirect(onDone?: () => void) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const pushToast = useUiStore((s) => s.pushToast);
  return useMutation({
    mutationFn: (userId: string) => conversationsApi.createDirect(userId),
    onSuccess: async (conversation) => {
      queryClient.setQueryData(conversationKeys.one(conversation.id), conversation);
      await queryClient.invalidateQueries({ queryKey: conversationKeys.list, exact: true });
      onDone?.();
      void navigate(`/chats/${conversation.id}`);
    },
    onError: (err) => {
      pushToast('error', errorMessage(err instanceof ApiError ? err.code : null));
    },
  });
}
