// client/src/features/friends/friends.api.ts — REST /friendships/*:
// GET / (bạn bè ACCEPTED), GET /requests (lời mời đến PENDING), POST /requests { userId }, PATCH /requests/:id/accept|reject,
// DELETE /requests/:id (người gửi hủy), POST|DELETE /users/:id/block.
// Server không có API liệt kê lời mời đã gửi → id lời mời mình gửi trong phiên được giữ ở Q['friends','sent']
// (userId → friendshipId) để hủy.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { errorMessage } from '../../i18n/errors';
import { vi } from '../../i18n/vi';
import type { Friendship } from '../../lib/api/contract';
import { ApiError } from '../../lib/api/http';
import { http } from '../../lib/api/http';
import { toFriendship } from '../../lib/api/mappers';
import { useAuthStore } from '../../stores/auth.store';
import { useUiStore } from '../../stores/ui.store';

export const friendKeys = {
  all: ['friends'] as const,
  list: ['friends', 'list'] as const,
  requests: ['friends', 'requests'] as const,
  blocked: ['friends', 'blocked'] as const,
  sent: ['friends', 'sent'] as const,
};

export type SentRequests = Record<string, string>;

const rid = (id: string) => encodeURIComponent(id);

export const friendsApi = {
  list: async (meId: string): Promise<Friendship[]> =>
    (await http<unknown[]>('/friendships')).map((f) => toFriendship(f, meId)),
  requests: async (meId: string): Promise<Friendship[]> =>
    (await http<unknown[]>('/friendships/requests')).map((f) => toFriendship(f, meId)),
  blocked: async (meId: string): Promise<Friendship[]> =>
    (await http<unknown[]>('/friendships/blocked')).map((f) => toFriendship(f, meId)),
  send: async (userId: string, meId: string): Promise<Friendship> =>
    toFriendship(await http<unknown>('/friendships/requests', { method: 'POST', body: { userId } }), meId),
  accept: (id: string) => http<unknown>(`/friendships/requests/${rid(id)}/accept`, { method: 'PATCH' }),
  reject: (id: string) => http<unknown>(`/friendships/requests/${rid(id)}/reject`, { method: 'PATCH' }),
  cancel: (id: string) => http<unknown>(`/friendships/requests/${rid(id)}`, { method: 'DELETE' }),
  block: (userId: string) => http<unknown>(`/friendships/users/${rid(userId)}/block`, { method: 'POST' }),
  unblock: (userId: string) => http<unknown>(`/friendships/users/${rid(userId)}/block`, { method: 'DELETE' }),
};

export function useFriends() {
  const meId = useAuthStore((s) => s.user?.id ?? '');
  return useQuery({ queryKey: friendKeys.list, queryFn: () => friendsApi.list(meId), enabled: meId !== '' });
}

export function useFriendRequests() {
  const meId = useAuthStore((s) => s.user?.id ?? '');
  return useQuery({ queryKey: friendKeys.requests, queryFn: () => friendsApi.requests(meId), enabled: meId !== '' });
}

export function useBlockedUsers() {
  const meId = useAuthStore((s) => s.user?.id ?? '');
  return useQuery({ queryKey: friendKeys.blocked, queryFn: () => friendsApi.blocked(meId), enabled: meId !== '' });
}

export function useSentRequests(): SentRequests {
  return useQuery<SentRequests>({ queryKey: friendKeys.sent, queryFn: () => ({}), staleTime: Infinity }).data ?? {};
}

const codeOf = (err: unknown) => (err instanceof ApiError ? err.code : null);

export function useFriendActions() {
  const queryClient = useQueryClient();
  const meId = useAuthStore((s) => s.user?.id ?? '');
  const pushToast = useUiStore((s) => s.pushToast);
  const setSent = (userId: string, id: string | null) => {
    queryClient.setQueryData<SentRequests>(friendKeys.sent, (prev = {}) => {
      const { [userId]: _removed, ...rest } = prev;
      return id ? { ...rest, [userId]: id } : rest;
    });
  };
  const onError = (err: unknown) => {
    pushToast('error', errorMessage(codeOf(err)));
  };
  const refresh = () => queryClient.invalidateQueries({ queryKey: friendKeys.all });

  const send = useMutation({
    mutationFn: (userId: string) => friendsApi.send(userId, meId),
    onSuccess: (f, userId) => {
      setSent(userId, f.id);
      pushToast('success', vi.friends.requestSent);
    },
    onError,
  });
  const cancel = useMutation({
    mutationFn: ({ requestId }: { userId: string; requestId: string }) => friendsApi.cancel(requestId),
    onSuccess: (_r, { userId }) => {
      setSent(userId, null);
    },
    onError: (err, { userId }) => {
      // Lời mời đã được chấp nhận/từ chối ở phía bên kia → bỏ trạng thái "đã gửi".
      if (codeOf(err) === 'REQUEST_NOT_FOUND') {
        setSent(userId, null);
        void refresh();
      }
      onError(err);
    },
  });
  const accept = useMutation({
    mutationFn: (requestId: string) => friendsApi.accept(requestId),
    onSuccess: () => {
      pushToast('success', vi.friends.accepted);
      void refresh();
    },
    onError: (err) => {
      onError(err);
      void refresh();
    },
  });
  const reject = useMutation({
    mutationFn: (requestId: string) => friendsApi.reject(requestId),
    onSettled: () => {
      void refresh();
    },
    onError,
  });
  const block = useMutation({
    mutationFn: (userId: string) => friendsApi.block(userId),
    onSuccess: () => {
      pushToast('success', vi.friends.blocked);
      void refresh();
    },
    onError,
  });
  const unblock = useMutation({
    mutationFn: (userId: string) => friendsApi.unblock(userId),
    onSuccess: () => {
      pushToast('success', vi.friends.unblocked);
      void refresh();
    },
    onError,
  });
  return { send, cancel, accept, reject, block, unblock };
}
