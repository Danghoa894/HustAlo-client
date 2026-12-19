// client/src/lib/api/mappers.ts — chuyển document Mongo thô (JSON từ hustalo-server: `_id`, ObjectId có thể đã
// populate hoặc chỉ là chuỗi, ngày dạng ISO) sang kiểu chuẩn hóa trong contract.ts. Mọi dữ liệu REST/socket đi qua
// đây trước khi vào cache để UI không phụ thuộc chi tiết lưu trữ của server.
import type {
  CallLogStatus,
  CallRecord,
  Conversation,
  Friendship,
  FriendshipStatus,
  LastMessagePreview,
  Member,
  MemberRole,
  Message,
  MessageFile,
  MessageReaction,
  MessageType,
  UserMe,
  UserPublic,
} from './contract';

type Raw = Record<string, unknown>;

const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null;
const str = (v: unknown): string =>
  typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : '';
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

/** id của một tham chiếu: chuỗi ObjectId hoặc document đã populate ({ _id } / { id }). */
export function refId(v: unknown): string {
  if (isObj(v)) return str(v._id ?? v.id);
  return str(v);
}

/** Document đã populate thì trả lại, ngược lại null. */
const populated = (v: unknown): Raw | null => (isObj(v) ? v : null);

export function toUser(raw: unknown): UserPublic {
  const u = isObj(raw) ? raw : {};
  return {
    id: str(u.id ?? u._id),
    username: str(u.username),
    displayName: str(u.displayName),
    avatarUrl: strOrNull(u.avatarUrl),
    lastSeenAt: strOrNull(u.lastSeenAt),
  };
}

export function toUserMe(raw: unknown): UserMe {
  const u = isObj(raw) ? raw : {};
  return { ...toUser(u), email: str(u.email) };
}

function toFile(raw: unknown): MessageFile | null {
  if (!isObj(raw) || typeof raw.url !== 'string' || raw.url === '') return null;
  return {
    url: raw.url,
    name: str(raw.name),
    mimeType: str(raw.mimeType),
    size: typeof raw.size === 'number' ? raw.size : 0,
  };
}

const MESSAGE_TYPES: readonly MessageType[] = ['TEXT', 'IMAGE', 'FILE', 'SYSTEM'];
const toMessageType = (v: unknown): MessageType =>
  MESSAGE_TYPES.includes(v as MessageType) ? (v as MessageType) : 'TEXT';

function toReactions(raw: unknown): MessageReaction[] {
  if (!Array.isArray(raw)) return [];
  const out: MessageReaction[] = [];
  for (const item of raw) {
    if (!isObj(item)) continue;
    const emoji = str(item.emoji);
    const userId = refId(item.userId);
    if (emoji && userId) out.push({ emoji, userId });
  }
  return out;
}

/**
 * Tin nhắn. `senderId` đã populate ở history/message:send/message:new, chưa populate ở message:updated /
 * message:recalled → sender.displayName rỗng (mergeMessages giữ tên của bản đã có trong cache).
 */
export function toMessage(raw: unknown): Message {
  const m = isObj(raw) ? raw : {};
  const sender = populated(m.senderId);
  const senderId = refId(m.senderId);
  return {
    id: str(m._id ?? m.id),
    conversationId: refId(m.conversationId),
    senderId,
    sender: {
      id: senderId,
      displayName: sender ? str(sender.displayName) : '',
      avatarUrl: sender ? strOrNull(sender.avatarUrl) : null,
    },
    clientMessageId: strOrNull(m.clientMessageId),
    type: toMessageType(m.type),
    content: typeof m.content === 'string' ? m.content : null,
    file: toFile(m.file),
    replyToMessageId: m.replyToMessageId ? refId(m.replyToMessageId) : null,
    createdAt: str(m.createdAt),
    editedAt: strOrNull(m.editedAt),
    recalledAt: strOrNull(m.recalledAt),
    reactions: toReactions(m.reactions),
  };
}

/** Chuỗi preview của tin cuối cho danh sách chat. */
export function previewText(m: Pick<Message, 'type' | 'content' | 'file'>): string | null {
  if (m.type === 'IMAGE') return '[Hình ảnh]';
  if (m.type === 'FILE') return `[Tệp] ${m.file?.name ?? ''}`.trim();
  return m.content;
}

export function toLastMessage(raw: unknown): LastMessagePreview | null {
  if (!isObj(raw)) return null;
  const m = toMessage(raw);
  return {
    id: m.id,
    senderId: m.senderId,
    type: m.type,
    preview: previewText(m),
    createdAt: m.createdAt,
    recalledAt: m.recalledAt,
  };
}

const toRole = (v: unknown): MemberRole => (v === 'OWNER' ? 'OWNER' : 'MEMBER');

export function toMember(raw: unknown): Member {
  const m = isObj(raw) ? raw : {};
  const user = toUser(m.userId);
  return {
    userId: user.id,
    user,
    role: toRole(m.role),
    joinedAt: str(m.joinedAt),
    lastReadMessageId: m.lastReadMessageId ? refId(m.lastReadMessageId) : null,
    lastDeliveredMessageId: null,
  };
}

/** GET /conversations/:id, POST /conversations/direct|group, POST …/members → { conversation, members }. */
export function toConversation(raw: unknown): Conversation {
  const r = isObj(raw) ? raw : {};
  const c = isObj(r.conversation) ? r.conversation : r;
  const members = Array.isArray(r.members) ? r.members.map(toMember) : [];
  return {
    id: str(c._id ?? c.id),
    type: c.type === 'GROUP' ? 'GROUP' : 'DIRECT',
    title: strOrNull(c.name),
    avatarUrl: strOrNull(c.avatarUrl),
    createdBy: refId(c.createdBy),
    members,
    memberCount: members.length,
    createdAt: str(c.createdAt),
    updatedAt: str(c.updatedAt),
  };
}

/** Một phần tử của GET /conversations (chưa có thành viên; lastMessageId đã populate). */
export interface RawConversationListItem {
  id: string;
  type: 'DIRECT' | 'GROUP';
  title: string | null;
  avatarUrl: string | null;
  lastMessage: LastMessagePreview | null;
  updatedAt: string;
}

export function toConversationListItem(raw: unknown): RawConversationListItem {
  const c = isObj(raw) ? raw : {};
  return {
    id: str(c._id ?? c.id),
    type: c.type === 'GROUP' ? 'GROUP' : 'DIRECT',
    title: strOrNull(c.name),
    avatarUrl: strOrNull(c.avatarUrl),
    lastMessage: toLastMessage(c.lastMessageId),
    updatedAt: str(c.updatedAt),
  };
}

const FRIEND_STATUSES: readonly FriendshipStatus[] = ['PENDING', 'ACCEPTED', 'REJECTED', 'BLOCKED'];

/** Friendship; `meId` để chọn "người còn lại" trong hai đầu đã populate. */
export function toFriendship(raw: unknown, meId: string): Friendship {
  const f = isObj(raw) ? raw : {};
  const requesterId = refId(f.requesterId);
  const addresseeId = refId(f.addresseeId);
  const otherRaw = requesterId === meId ? populated(f.addresseeId) : populated(f.requesterId);
  return {
    id: str(f._id ?? f.id),
    requesterId,
    addresseeId,
    status: FRIEND_STATUSES.includes(f.status as FriendshipStatus) ? (f.status as FriendshipStatus) : 'PENDING',
    other: otherRaw ? toUser(otherRaw) : null,
    createdAt: str(f.createdAt),
    updatedAt: str(f.updatedAt),
  };
}

const CALL_STATUSES: readonly CallLogStatus[] = ['RINGING', 'COMPLETED', 'MISSED', 'REJECTED', 'BUSY', 'FAILED'];

/** CallLog (GET /calls) theo góc nhìn `meId`. */
export function toCallRecord(raw: unknown, meId: string): CallRecord {
  const c = isObj(raw) ? raw : {};
  const callerId = refId(c.callerId);
  const outgoing = callerId === meId;
  const peerRaw = outgoing ? c.receiverId : c.callerId;
  const peer = isObj(peerRaw) ? toUser(peerRaw) : { ...toUser({}), id: refId(peerRaw) };
  return {
    id: str(c._id ?? c.id),
    conversationId: c.conversationId ? refId(c.conversationId) : null,
    callType: c.type === 'VIDEO' ? 'VIDEO' : 'AUDIO',
    direction: outgoing ? 'OUTGOING' : 'INCOMING',
    peer,
    status: CALL_STATUSES.includes(c.status as CallLogStatus) ? (c.status as CallLogStatus) : 'FAILED',
    createdAt: str(c.createdAt ?? c.startedAt),
    answeredAt: strOrNull(c.answeredAt),
    endedAt: strOrNull(c.endedAt),
    durationSec: typeof c.duration === 'number' ? c.duration : 0,
  };
}
