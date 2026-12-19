// client/src/features/chat/messages.api.ts — lịch sử tin GET /conversations/:id/messages?cursor=&limit= (server trả
// mới → cũ, `meta.nextCursor` để tải trang cũ hơn), tìm kiếm, sửa (PATCH /messages/:id), thu hồi
// (POST /messages/:id/revoke), tải tệp (POST /uploads). Cache Q['messages', id] giữ mảng tăng dần theo (createdAt, id).
import type { QueryClient } from '@tanstack/react-query';
import { HISTORY_PAGE_DEFAULT, type Message, type MessagePage, type UploadedFile } from '../../lib/api/contract';
import { http } from '../../lib/api/http';
import { toMessage } from '../../lib/api/mappers';
import { mergeMessages } from './message-state';

export interface MessagesState {
  items: Message[];
  nextBefore: string | null;
}

export const messagesKey = (conversationId: string) => ['messages', conversationId] as const;

const base = (conversationId: string) => `/conversations/${encodeURIComponent(conversationId)}/messages`;

interface RawPage {
  items: unknown[];
  meta: { hasMore: boolean; nextCursor: string | null };
}

export const messagesApi = {
  page: async (conversationId: string, q: { before?: string; limit?: number } = {}): Promise<MessagePage> => {
    const params = new URLSearchParams({ limit: String(q.limit ?? HISTORY_PAGE_DEFAULT) });
    if (q.before) params.set('cursor', q.before);
    const res = await http<RawPage>(`${base(conversationId)}?${params.toString()}`);
    return { items: res.items.map(toMessage).reverse(), nextBefore: res.meta.hasMore ? res.meta.nextCursor : null };
  },
  search: async (conversationId: string, q: string): Promise<Message[]> =>
    (await http<unknown[]>(`${base(conversationId)}/search?q=${encodeURIComponent(q)}`)).map(toMessage),
  edit: async (messageId: string, content: string): Promise<Message> =>
    toMessage(
      await http<unknown>(`/messages/${encodeURIComponent(messageId)}`, { method: 'PATCH', body: { content } }),
    ),
  recall: async (messageId: string): Promise<Message> =>
    toMessage(await http<unknown>(`/messages/${encodeURIComponent(messageId)}/revoke`, { method: 'POST' })),
  react: async (messageId: string, emoji: string): Promise<Message> =>
    toMessage(
      await http<unknown>(`/messages/${encodeURIComponent(messageId)}/reactions`, {
        method: 'POST',
        body: { emoji },
      }),
    ),
  upload: (file: File): Promise<UploadedFile> => {
    const form = new FormData();
    form.append('file', file);
    return http<UploadedFile>('/uploads', { method: 'POST', body: form });
  },
};

/** Hợp nhất tin vào cache nếu phòng đã được tải (chưa tải thì bỏ — mở phòng sẽ tải trang mới nhất). */
export function mergeIntoCache(queryClient: QueryClient, conversationId: string, incoming: Message[]): void {
  queryClient.setQueryData<MessagesState>(messagesKey(conversationId), (prev) =>
    prev ? { ...prev, items: mergeMessages(prev.items, incoming) } : prev,
  );
}

/**
 * Sync sau reconnect: server chỉ phân trang về phía cũ, nên tải trang mới nhất. Nếu trang đó còn chứa tin mới nhất
 * đã biết → hợp nhất (không hổng); ngược lại khoảng trống > 1 trang → thay cache bằng trang mới nhất.
 */
export async function syncLatest(queryClient: QueryClient, conversationId: string): Promise<Message[]> {
  const prev = queryClient.getQueryData<MessagesState>(messagesKey(conversationId));
  if (!prev) return [];
  const page = await messagesApi.page(conversationId);
  const newest = prev.items.at(-1);
  const overlaps = !newest || page.items.some((m) => m.id === newest.id) || page.nextBefore === null;
  const known = new Set(prev.items.map((m) => m.id));
  queryClient.setQueryData<MessagesState>(messagesKey(conversationId), (cur) =>
    overlaps && cur
      ? { ...cur, items: mergeMessages(cur.items, page.items) }
      : { items: page.items, nextBefore: page.nextBefore },
  );
  return page.items.filter((m) => !known.has(m.id));
}
