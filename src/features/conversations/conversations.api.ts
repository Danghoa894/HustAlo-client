// client/src/features/conversations/conversations.api.ts — REST /conversations/* và tìm người dùng GET /users?keyword=.
// Query key: ['conversations'] (mảng ConversationSummary), ['conversation', id], ['users','search',q].
// GET /conversations của server không kèm thành viên → mỗi dòng ghép thêm GET /conversations/:id (cache
// ['conversation', id], staleTime DETAIL_STALE_MS) để có tên/peer của hội thoại DIRECT và cursor đã xem của mình.
import type { QueryClient } from '@tanstack/react-query';
import type { Conversation, ConversationSummary, UserPublic } from '../../lib/api/contract';
import { http } from '../../lib/api/http';
import { toConversation, toConversationListItem, toUser, type RawConversationListItem } from '../../lib/api/mappers';

export const conversationKeys = {
  list: ['conversations'] as const,
  one: (id: string) => ['conversation', id] as const,
  userSearch: (q: string) => ['users', 'search', q] as const,
};

/** staleTime của tìm kiếm người dùng. */
export const USER_SEARCH_STALE_MS = 30_000;
/** Chi tiết hội thoại (thành viên) ít đổi; event conversation:member_* làm mới khi cần. */
export const DETAIL_STALE_MS = 5 * 60_000;

const base = (id: string) => `/conversations/${encodeURIComponent(id)}`;

export const conversationsApi = {
  listRaw: async (): Promise<RawConversationListItem[]> =>
    (await http<unknown[]>('/conversations')).map(toConversationListItem),
  get: async (id: string): Promise<Conversation> => toConversation(await http<unknown>(base(id))),
  createDirect: async (userId: string): Promise<Conversation> =>
    toConversation(await http<unknown>('/conversations/direct', { method: 'POST', body: { userId } })),
  createGroup: async (name: string, memberIds: string[]): Promise<Conversation> =>
    toConversation(await http<unknown>('/conversations/group', { method: 'POST', body: { name, memberIds } })),
  /** PATCH trả document hội thoại (không kèm thành viên). */
  rename: (id: string, name: string) => http<unknown>(base(id), { method: 'PATCH', body: { name } }),
  addMembers: async (id: string, userIds: string[]): Promise<Conversation> =>
    toConversation(await http<unknown>(`${base(id)}/members`, { method: 'POST', body: { userIds } })),
  removeMember: (id: string, userId: string) =>
    http<undefined>(`${base(id)}/members/${encodeURIComponent(userId)}`, { method: 'DELETE' }),
  leaveGroup: (id: string) =>
    http<{ left: boolean; newOwnerId: string | null }>(`${base(id)}/leave`, { method: 'POST' }),
  searchUsers: async (keyword: string): Promise<UserPublic[]> =>
    (await http<unknown[]>(`/users?keyword=${encodeURIComponent(keyword)}`)).map(toUser),
};

/** Chi tiết hội thoại qua cache (dùng chung với ChatRoomPane). */
export function fetchConversation(queryClient: QueryClient, id: string): Promise<Conversation> {
  return queryClient.query({
    queryKey: conversationKeys.one(id),
    queryFn: () => conversationsApi.get(id),
    staleTime: DETAIL_STALE_MS,
  });
}

/** Tin cuối của người khác mới hơn cursor đã xem của mình (ObjectId tăng theo thời gian). */
export function computeUnread(
  last: ConversationSummary['lastMessage'],
  myLastReadMessageId: string | null,
  meId: string,
): boolean {
  if (!last || last.senderId === meId) return false;
  return myLastReadMessageId === null || last.id > myLastReadMessageId;
}

export function toSummary(item: RawConversationListItem, conv: Conversation, meId: string): ConversationSummary {
  const me = conv.members.find((m) => m.userId === meId);
  const peer = conv.type === 'DIRECT' ? conv.members.find((m) => m.userId !== meId)?.user : undefined;
  const myLastReadMessageId = me?.lastReadMessageId ?? null;
  return {
    id: item.id,
    type: item.type,
    title: conv.title ?? item.title,
    avatarUrl: conv.avatarUrl ?? item.avatarUrl,
    ...(peer ? { peer } : {}),
    members: conv.members,
    memberCount: conv.memberCount,
    lastMessage: item.lastMessage,
    lastMessageAt: item.lastMessage?.createdAt ?? item.updatedAt,
    hasUnread: computeUnread(item.lastMessage, myLastReadMessageId, meId),
    myLastReadMessageId,
  };
}

export const byRecent = (a: ConversationSummary, b: ConversationSummary) =>
  Date.parse(b.lastMessageAt) - Date.parse(a.lastMessageAt);

/** Danh sách chat đầy đủ (dòng nào tải chi tiết lỗi — vd. vừa bị xóa khỏi nhóm — thì bỏ qua). */
export async function listSummaries(queryClient: QueryClient, meId: string): Promise<ConversationSummary[]> {
  const items = await conversationsApi.listRaw();
  const rows = await Promise.all(
    items.map(async (item) => {
      try {
        return toSummary(item, await fetchConversation(queryClient, item.id), meId);
      } catch {
        return null;
      }
    }),
  );
  return rows.filter((r): r is ConversationSummary => r !== null).sort(byRecent);
}
