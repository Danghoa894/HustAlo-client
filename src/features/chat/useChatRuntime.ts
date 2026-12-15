// client/src/features/chat/useChatRuntime.ts — bật chat-runtime, presence-runtime và nhận event lời mời kết bạn khi đã
// đăng nhập (gắn ở RootLayout)
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useAuthStore } from '../../stores/auth.store';
import { startFriendsRuntime } from '../friends/friends-runtime';
import { startPresenceRuntime } from '../presence/presence-runtime';
import { startChatRuntime } from './chat-runtime';

export function useChatRuntime(): void {
  const queryClient = useQueryClient();
  const meId = useAuthStore((s) => s.user?.id ?? '');
  useEffect(() => {
    if (!meId) return;
    const stopChat = startChatRuntime({ queryClient, meId });
    const stopPresence = startPresenceRuntime();
    const stopFriends = startFriendsRuntime({ queryClient });
    return () => {
      stopFriends();
      stopPresence();
      stopChat();
    };
  }, [queryClient, meId]);
}
