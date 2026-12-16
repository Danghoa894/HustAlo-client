// client/src/test/fixtures.ts — dữ liệu mẫu (đúng dạng JSON của hustalo-server) và helper fetch giả cho unit test client
import type {
  AuthResponse,
  Conversation,
  ConversationSummary,
  ErrorCode,
  Member,
  Message,
  UserMe,
  UserPublic,
} from '../lib/api/contract';

export const userMe = (over: Partial<UserMe> = {}): UserMe => ({
  id: '6720a1b2c3d4e5f601234561',
  email: 'alice@hustalo.local',
  username: 'alice',
  displayName: 'Alice Nguyễn',
  avatarUrl: null,
  lastSeenAt: null,
  ...over,
});

/** JWT giả (chỉ payload có `exp`, chữ ký bỏ qua) để token-storage đọc được hạn. */
export const fakeJwt = (ttlMs = 15 * 60_000, sub = userMe().id): string => {
  const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub, type: 'access', exp: Math.floor((Date.now() + ttlMs) / 1000) })}.sig`;
};

export const authResponse = (ttlMs = 15 * 60_000): AuthResponse => ({
  accessToken: fakeJwt(ttlMs),
  refreshToken: 'refresh-1',
  user: userMe(),
});

/** Bản ghi User thô như server trả (`_id`, không có `id`). */
export const rawUser = (over: Partial<UserMe> = {}) => {
  const { id, ...rest } = userMe(over);
  return { _id: id, ...rest };
};

/** data của POST /auth/login | /auth/register. */
export const rawAuth = (accessToken = fakeJwt(), over: Partial<UserMe> = {}) => ({
  user: rawUser(over),
  accessToken,
  refreshToken: 'refresh-1',
});

/** Body JSON thành công của server: { success: true, data }. */
export const ok = (data: unknown) => ({ success: true, data });

export const jsonResponse = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

export const okResponse = (data: unknown, status = 200) => jsonResponse(status, ok(data));

export const errorResponse = (
  status: number,
  code: ErrorCode,
  extra: { details?: unknown; headers?: Record<string, string> } = {},
) =>
  jsonResponse(
    status,
    {
      success: false,
      error: {
        code,
        message: 'server message',
        ...(extra.details ? { details: extra.details } : {}),
      },
    },
    extra.headers,
  );

/** URL đã gọi (bỏ base /api/v1) của lần gọi thứ `i`. */
export const calledPath = (mock: { mock: { calls: unknown[][] } }, i: number): string =>
  String(mock.mock.calls[i]?.[0]).replace(/^\/api\/v1/, '');

/** URL của đối số đầu tiên của fetch (string | URL | Request). */
export const urlOf = (input: unknown): string =>
  typeof input === 'string' ? input : input instanceof URL ? input.href : input instanceof Request ? input.url : '';

/** Body JSON của lần gọi fetch thứ `i`. */
export const requestBody = (mock: { mock: { calls: unknown[][] } }, i: number): unknown => {
  const body = (mock.mock.calls[i]?.[1] as RequestInit | undefined)?.body;
  return typeof body === 'string' ? (JSON.parse(body) as unknown) : undefined;
};

// ---- Dữ liệu miền (đã map, dạng client dùng) ----
export const ME_ID = '6720a1b2c3d4e5f601234561';
export const BOB_ID = '6720a1b2c3d4e5f601234562';
export const CAROL_ID = '6720a1b2c3d4e5f601234563';
export const CONV_ID = '6720a1b2c3d4e5f6012345aa';

export const userPublic = (id: string, displayName: string, over: Partial<UserPublic> = {}): UserPublic => ({
  id,
  username: displayName.toLowerCase().replace(/[^a-z0-9_]/g, ''),
  displayName,
  avatarUrl: null,
  lastSeenAt: null,
  ...over,
});
export const ALICE = userPublic(ME_ID, 'Alice');
export const BOB = userPublic(BOB_ID, 'Bob');
export const CAROL = userPublic(CAROL_ID, 'Carol');

export const member = (user: UserPublic, over: Partial<Member> = {}): Member => ({
  userId: user.id,
  user,
  role: 'MEMBER',
  joinedAt: '2026-10-01T00:00:00.000Z',
  lastReadMessageId: null,
  lastDeliveredMessageId: null,
  ...over,
});

export const message = (id: string, over: Partial<Message> = {}): Message => ({
  id,
  conversationId: CONV_ID,
  senderId: ME_ID,
  sender: { id: ME_ID, displayName: 'Alice', avatarUrl: null },
  clientMessageId: null,
  type: 'TEXT',
  content: 'x',
  file: null,
  replyToMessageId: null,
  createdAt: '2026-10-28T10:00:00.000Z',
  editedAt: null,
  recalledAt: null,
  ...over,
});

export const directConversation = (over: Partial<Conversation> = {}): Conversation => ({
  id: CONV_ID,
  type: 'DIRECT',
  title: null,
  avatarUrl: null,
  createdBy: ME_ID,
  members: [member(ALICE), member(BOB)],
  memberCount: 2,
  createdAt: '2026-10-01T00:00:00.000Z',
  updatedAt: '2026-10-01T00:00:00.000Z',
  ...over,
});

export const groupConversation = (over: Partial<Conversation> = {}): Conversation => ({
  id: CONV_ID,
  type: 'GROUP',
  title: 'Nhóm học',
  avatarUrl: null,
  createdBy: ME_ID,
  members: [member(ALICE, { role: 'OWNER' }), member(BOB), member(CAROL)],
  memberCount: 3,
  createdAt: '2026-10-01T00:00:00.000Z',
  updatedAt: '2026-10-01T00:00:00.000Z',
  ...over,
});

const peerOf = (c: Conversation): { peer?: UserPublic } => {
  const peer = c.members.find((m) => m.userId !== ME_ID)?.user;
  return peer ? { peer } : {};
};

export const summaryOf = (c: Conversation, over: Partial<ConversationSummary> = {}): ConversationSummary => ({
  id: c.id,
  type: c.type,
  title: c.title,
  avatarUrl: c.avatarUrl,
  ...(c.type === 'DIRECT' ? peerOf(c) : {}),
  members: c.members,
  memberCount: c.memberCount,
  lastMessage: null,
  lastMessageAt: c.updatedAt,
  hasUnread: false,
  myLastReadMessageId: null,
  ...over,
});

// ---- Dữ liệu thô như server trả (Mongo `_id`, populate) ----
export const rawUserPublic = (u: UserPublic) => {
  const { id, ...rest } = u;
  return { _id: id, ...rest };
};

export const rawMessage = (m: Message) => ({
  _id: m.id,
  conversationId: m.conversationId,
  senderId: { _id: m.sender.id, displayName: m.sender.displayName, avatarUrl: m.sender.avatarUrl },
  clientMessageId: m.clientMessageId,
  type: m.type,
  content: m.content ?? '',
  file: m.file,
  replyToMessageId: m.replyToMessageId,
  editedAt: m.editedAt,
  recalledAt: m.recalledAt,
  createdAt: m.createdAt,
  updatedAt: m.createdAt,
});

/** GET /conversations/:id → { conversation, members } (thành viên populate userId). */
export const rawConversation = (c: Conversation) => ({
  conversation: {
    _id: c.id,
    type: c.type,
    name: c.title,
    avatarUrl: c.avatarUrl,
    createdBy: c.createdBy,
    lastMessageId: null,
    lastMessageAt: c.updatedAt,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  },
  members: c.members.map((m) => ({
    conversationId: c.id,
    userId: rawUserPublic(m.user),
    role: m.role,
    joinedAt: m.joinedAt,
    lastReadMessageId: m.lastReadMessageId,
    leftAt: null,
  })),
});
