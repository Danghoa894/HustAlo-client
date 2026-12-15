// client/src/features/conversations/cache.ts — cập nhật cache TanStack Query sau thao tác/event hội thoại.
// Q['conversations'] là mảng ConversationSummary sắp theo tin mới nhất; cập nhật cục bộ khi có tin mới để không phải
// tải lại danh sách (giới hạn REST của server: 300 request / 10 phút / IP).
import type { QueryClient } from '@tanstack/react-query';
import type { Conversation, ConversationSummary } from '../../lib/api/contract';
import { byRecent, conversationKeys } from './conversations.api';

/** Q['conversation', id] = bản mới; danh sách tải lại (tên/thành viên đổi). */
export async function syncConversation(queryClient: QueryClient, conv: Conversation): Promise<void> {
  queryClient.setQueryData(conversationKeys.one(conv.id), conv);
  await queryClient.invalidateQueries({ queryKey: conversationKeys.list });
}

/** Sửa một dòng danh sách đã tải; `resort` → sắp lại theo lastMessageAt. */
export function patchSummary(
  queryClient: QueryClient,
  conversationId: string,
  patch: Partial<ConversationSummary>,
  resort = false,
): boolean {
  let found = false;
  queryClient.setQueryData<ConversationSummary[]>(conversationKeys.list, (data) => {
    if (!data) return data;
    const next = data.map((c) => {
      if (c.id !== conversationId) return c;
      found = true;
      return { ...c, ...patch };
    });
    return resort ? [...next].sort(byRecent) : next;
  });
  return found;
}

/** Dòng danh sách đã tải của một hội thoại (nếu có). */
export function findSummary(queryClient: QueryClient, conversationId: string): ConversationSummary | undefined {
  return queryClient.getQueryData<ConversationSummary[]>(conversationKeys.list)?.find((x) => x.id === conversationId);
}

/** Bỏ hội thoại khỏi danh sách (bị xóa khỏi nhóm) rồi tải lại từ server. */
export async function dropFromList(queryClient: QueryClient, conversationId: string): Promise<void> {
  await queryClient.cancelQueries({ queryKey: conversationKeys.list, exact: true }, { silent: true });
  queryClient.setQueryData<ConversationSummary[]>(conversationKeys.list, (data) =>
    data ? data.filter((c) => c.id !== conversationId) : data,
  );
  queryClient.removeQueries({ queryKey: conversationKeys.one(conversationId) });
  await queryClient.invalidateQueries({ queryKey: conversationKeys.list, exact: true });
}

/** Cập nhật cursor của một thành viên trong Q['conversation', id] (message:seen / message:delivered). */
export function patchMemberCursor(
  queryClient: QueryClient,
  conversationId: string,
  userId: string,
  patch: { lastReadMessageId?: string; lastDeliveredMessageId?: string },
): void {
  const advance = (cur: string | null, next: string | undefined) =>
    next !== undefined && (cur === null || next > cur) ? next : cur;
  queryClient.setQueryData<Conversation>(conversationKeys.one(conversationId), (prev) =>
    prev
      ? {
          ...prev,
          members: prev.members.map((m) =>
            m.userId === userId
              ? {
                  ...m,
                  lastReadMessageId: advance(m.lastReadMessageId, patch.lastReadMessageId),
                  lastDeliveredMessageId: advance(m.lastDeliveredMessageId, patch.lastDeliveredMessageId),
                }
              : m,
          ),
        }
      : prev,
  );
}
