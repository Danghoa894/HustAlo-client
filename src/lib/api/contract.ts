// client/src/lib/api/contract.ts — hợp đồng client ↔ hustalo-server (Express + Socket.IO).
// Nguồn sự thật là code backend ở ../hustalo-server (validators/, models/, sockets/types.ts). File này chỉ khai báo:
// - hằng số nghiệp vụ trùng với validator của server (độ dài, cửa sổ sửa/thu hồi…);
// - tham số chỉnh riêng của client (throttle typing, backoff outbox, ngưỡng WebRTC…);
// - kiểu dữ liệu đã chuẩn hóa mà UI dùng (mappers.ts chuyển document Mongo thô sang các kiểu này);
// - tên event Socket.IO.

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

// ---- Ràng buộc từ validators của server ----
/** message.validator.ts: content ≤ 10000. */
export const MESSAGE_MAX_LENGTH = 10_000;
/** message.service.ts edit(): 15 phút. */
export const MESSAGE_EDIT_WINDOW_MS = 15 * MINUTE;
/** message.service.ts revoke(): 24 giờ. */
export const MESSAGE_RECALL_WINDOW_MS = 24 * HOUR;
/** message.service.ts history(): mặc định 30, tối đa 50. */
export const HISTORY_PAGE_DEFAULT = 30;
export const HISTORY_PAGE_MAX = 50;
/** auth.validator.ts / user.validator.ts */
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 30;
export const USERNAME_PATTERN = /^[a-zA-Z0-9_]+$/;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 64;
export const DISPLAY_NAME_MAX = 50;
/** conversation.validator.ts: tên nhóm 1..100; tạo nhóm cần 2..49 người khác; thêm tối đa 49 người/lần. */
export const GROUP_TITLE_MAX = 100;
export const GROUP_MIN_OTHER_MEMBERS = 2;
export const GROUP_MAX_OTHER_MEMBERS = 49;
export const GROUP_ADD_BATCH_MAX = 49;
/** config/upload.ts (mặc định .env): ảnh ≤ 10 MB, tệp ≤ 25 MB, chặn tệp thực thi. */
export const MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024;
export const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024;
export const FORBIDDEN_FILE_PATTERN = /\.(exe|bat|cmd|com|scr|msi|sh|ps1)$/i;
/** sockets/index.ts: cuộc gọi đổ chuông quá 30 s → MISSED. */
export const CALL_RING_TIMEOUT_MS = 30 * SECOND;

// ---- Tham số riêng của client ----
/** Tìm người dùng sau ≥ 2 ký tự (giảm số request; server nhận mọi từ khóa khác rỗng). */
export const USER_SEARCH_MIN_QUERY = 2;
export const TYPING_TTL_MS = 5 * SECOND;
export const TYPING_CLIENT_THROTTLE_MS = 3 * SECOND;
export const SOCKET_ACK_TIMEOUT_MS = 10 * SECOND;
/** Socket.IO server mặc định pingInterval 25 s + pingTimeout 20 s. */
export const SOCKET_PING_INTERVAL_MS = 25 * SECOND;
export const SOCKET_PING_TIMEOUT_MS = 20 * SECOND;
export const CLIENT_OUTBOX_MAX = 200;
export const OUTBOX_RETRY_BACKOFF_MS = [1000, 2000, 4000, 8000] as const;
export const OUTBOX_RETRY_MAX_DELAY_MS = 30 * SECOND;
export const OUTBOX_MAX_AGE_MS = 24 * HOUR;
/** Làm mới access token trước khi hết hạn (JWT `exp`). */
export const ACCESS_TOKEN_REFRESH_SKEW_S = 60;
export const CALL_MAX_ICE_RESTARTS = 2;
export const ICE_DISCONNECTED_GRACE_MS = 3 * SECOND;
export const REMOTE_VIDEO_STALL_MS = 1 * SECOND;
export const CALL_ICE_QUEUE_MAX = 200;
export const TURN_REFRESH_BEFORE_S = 5 * 60;

// ---- Hàm tiện ích văn bản ----
const EDGE_TRIM = /^[\s\u200B-\u200D\u2060\uFEFF]+|[\s\u200B-\u200D\u2060\uFEFF]+$/gu;

/** NFC + bỏ khoảng trắng/zero-width hai đầu (server cũng trim content). */
export function normalizeMessageText(input: string): string {
  return input.normalize('NFC').replace(EDGE_TRIM, '');
}

export function countCodePoints(s: string): number {
  return Array.from(s).length;
}

/** Bỏ dấu tiếng Việt, đ→d, chữ thường — lọc danh sách hội thoại cục bộ. */
export function normalizeForSearch(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'd').toLowerCase().trim();
}

/** Thứ tự tin: (createdAt, id) tăng dần — ObjectId tăng theo thời gian tạo. */
export function compareMessageOrder(
  a: { createdAt: string; id: string },
  b: { createdAt: string; id: string },
): number {
  const dt = Date.parse(a.createdAt) - Date.parse(b.createdAt);
  if (dt !== 0) return dt;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

// ---- Lỗi ----
/** Mã lỗi server (ApiError.code) hoặc mã client ('NETWORK_ERROR', 'ACK_TIMEOUT'). */
export type ErrorCode = string;

export interface AckOk<D> {
  ok: true;
  data: D;
}
export interface AckFail {
  ok: false;
  error: { code: ErrorCode; message: string };
}
export type AckResponse<D> = AckOk<D> | AckFail;

// ---- Người dùng / xác thực ----
export interface UserPublic {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  lastSeenAt: string | null;
}

export interface UserMe extends UserPublic {
  email: string;
}

export interface AuthResponse {
  user: UserMe;
  accessToken: string;
}

/** POST /auth/refresh: refresh token mới nằm trong Set-Cookie. */
export interface RefreshResponse {
  accessToken: string;
}

export interface RegisterRequest {
  email: string;
  username: string;
  password: string;
  displayName: string;
  otp?: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface UpdateMeRequest {
  displayName?: string;
  username?: string;
}

/** POST /uploads, POST /users/me/avatar (storage.service.ts). */
export interface UploadedFile {
  url: string;
  name: string;
  mimeType: string;
  size: number;
}

// ---- Hội thoại ----
export type ConversationType = 'DIRECT' | 'GROUP';
export type MemberRole = 'OWNER' | 'MEMBER';

export interface Member {
  userId: string;
  user: UserPublic;
  role: MemberRole;
  joinedAt: string;
  /** Cursor đã xem (lưu ở server qua message:seen). */
  lastReadMessageId: string | null;
  /** Cursor đã nhận — chỉ có từ event message:delivered trong phiên (server không lưu). */
  lastDeliveredMessageId: string | null;
}

export interface Conversation {
  id: string;
  type: ConversationType;
  /** GROUP: tên nhóm; DIRECT: null. */
  title: string | null;
  avatarUrl: string | null;
  createdBy: string;
  members: Member[];
  memberCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface LastMessagePreview {
  id: string;
  senderId: string;
  type: MessageType;
  preview: string | null;
  createdAt: string;
  recalledAt: string | null;
}

/** Một dòng danh sách chat: GET /conversations + thành viên từ GET /conversations/:id. */
export interface ConversationSummary {
  id: string;
  type: ConversationType;
  title: string | null;
  avatarUrl: string | null;
  /** DIRECT: người còn lại. */
  peer?: UserPublic;
  members: Member[];
  memberCount: number;
  lastMessage: LastMessagePreview | null;
  lastMessageAt: string;
  /** Tin cuối của người khác mới hơn cursor đã xem của mình. */
  hasUnread: boolean;
  myLastReadMessageId: string | null;
}

// ---- Tin nhắn ----
export type MessageType = 'TEXT' | 'IMAGE' | 'FILE' | 'SYSTEM';

export interface MessageFile {
  url: string;
  name: string;
  mimeType: string;
  size: number;
}

export interface MessageReaction {
  emoji: string;
  userId: string;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  sender: { id: string; displayName: string; avatarUrl: string | null };
  clientMessageId: string | null;
  type: MessageType;
  content: string | null;
  file: MessageFile | null;
  replyToMessageId: string | null;
  createdAt: string;
  editedAt: string | null;
  recalledAt: string | null;
  reactions?: MessageReaction[];
}

export interface MessagePage {
  items: Message[];
  /** Cursor tải trang cũ hơn (null = hết). */
  nextBefore: string | null;
}

/** Payload message:send (socketMessageSchema). */
export interface SendMessagePayload {
  clientMessageId: string;
  conversationId: string;
  type: 'TEXT' | 'IMAGE' | 'FILE';
  content?: string;
  file?: MessageFile;
  replyToMessageId?: string;
}

// ---- Bạn bè ----
export type FriendshipStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'BLOCKED';

export interface Friendship {
  id: string;
  requesterId: string;
  addresseeId: string;
  status: FriendshipStatus;
  /** Người còn lại (đã populate) — có ở GET /friendships, GET /friendships/requests. */
  other: UserPublic | null;
  createdAt: string;
  updatedAt: string;
}

// ---- Presence ----
export type PresenceStatus = 'ONLINE' | 'OFFLINE';

export interface PresenceEntry {
  userId: string;
  status: PresenceStatus;
  lastSeenAt: string | null;
}

// ---- Cuộc gọi ----
export type CallType = 'AUDIO' | 'VIDEO';
/** CallLog.status ở server. */
export type CallLogStatus = 'RINGING' | 'COMPLETED' | 'MISSED' | 'REJECTED' | 'BUSY' | 'FAILED';
/** Trạng thái cuộc gọi ở client (máy trạng thái cục bộ, server không phát call:state). */
export type CallStatus =
  | 'INITIATED'
  | 'RINGING'
  | 'ACCEPTED'
  | 'CONNECTING'
  | 'CONNECTED'
  | 'RECONNECTING'
  | 'ENDED'
  | 'REJECTED'
  | 'CANCELLED'
  | 'MISSED'
  | 'BUSY'
  | 'FAILED';
export const CALL_TERMINAL_STATUSES: readonly CallStatus[] = [
  'ENDED',
  'REJECTED',
  'CANCELLED',
  'MISSED',
  'BUSY',
  'FAILED',
];
export type CallEndReason =
  'HANGUP' | 'REJECTED' | 'CANCELLED' | 'TIMEOUT' | 'BUSY' | 'NETWORK_FAILURE' | 'MEDIA_FAILURE' | 'PEER_DISCONNECTED';
export type CallLocalPhase = 'IDLE' | 'PREPARING_MEDIA' | 'IN_CALL';

/** Một dòng lịch sử cuộc gọi (GET /calls) theo góc nhìn người xem. */
export interface CallRecord {
  id: string;
  conversationId: string | null;
  callType: CallType;
  direction: 'OUTGOING' | 'INCOMING';
  peer: UserPublic;
  status: CallLogStatus;
  createdAt: string;
  answeredAt: string | null;
  endedAt: string | null;
  durationSec: number;
}

export interface IceServer {
  urls: string[];
  username?: string;
  credential?: string;
}

export interface IceServersResponse {
  iceServers: IceServer[];
  iceTransportPolicy: 'all' | 'relay';
  expiresAt: string;
}

// ---- Socket.IO ----
export const EVENTS = {
  PRESENCE_LIST: 'presence:list',
  PRESENCE_ONLINE: 'presence:online',
  PRESENCE_OFFLINE: 'presence:offline',
  CONVERSATION_JOIN: 'conversation:join',
  CONVERSATION_LEAVE: 'conversation:leave',
  CONVERSATION_MEMBER_ADDED: 'conversation:member_added',
  CONVERSATION_MEMBER_REMOVED: 'conversation:member_removed',
  MESSAGE_SEND: 'message:send',
  MESSAGE_NEW: 'message:new',
  MESSAGE_UPDATED: 'message:updated',
  MESSAGE_RECALLED: 'message:recalled',
  MESSAGE_REACT: 'message:react',
  MESSAGE_REACTED: 'message:reacted',
  MESSAGE_DELIVERED: 'message:delivered',
  MESSAGE_SEEN: 'message:seen',
  TYPING_START: 'typing:start',
  TYPING_STOP: 'typing:stop',
  FRIEND_REQUEST: 'friend:request',
  FRIEND_ACCEPTED: 'friend:accepted',
  CALL_INVITE: 'call:invite',
  CALL_ACCEPT: 'call:accept',
  CALL_REJECT: 'call:reject',
  CALL_BUSY: 'call:busy',
  CALL_OFFER: 'call:offer',
  CALL_ANSWER: 'call:answer',
  CALL_ICE: 'call:ice',
  CALL_END: 'call:end',
} as const;

/** Payload của call:offer / call:answer (server chuyển tiếp nguyên văn kèm fromUserId). */
export interface CallSdpSignal {
  callId: string;
  fromUserId: string;
  sdp: { type: 'offer' | 'answer'; sdp: string; revision: number };
}

export interface IceCandidateInit {
  candidate: string;
  sdpMid: string | null;
  sdpMLineIndex: number | null;
  usernameFragment: string | null;
}

export interface CallIceSignal {
  callId: string;
  fromUserId: string;
  candidate: IceCandidateInit & { revision: number };
}
