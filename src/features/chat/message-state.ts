// client/src/features/chat/message-state.ts — hàm thuần cho danh sách tin trong cache:
// hợp nhất + sắp theo (createdAt, id), trạng thái tin của mình theo cursor thành viên, quyền sửa/thu hồi theo giờ
// server ước lượng (sửa ≤ 15 phút, thu hồi ≤ 24 giờ — message.service.ts).
import {
  MESSAGE_EDIT_WINDOW_MS,
  MESSAGE_RECALL_WINDOW_MS,
  compareMessageOrder,
  type Message,
} from '../../lib/api/contract';

export type ReceiptStatus = 'DELIVERED' | 'READ';
export type OwnStatus = 'SENT' | ReceiptStatus;

/**
 * Hợp nhất theo id (bản đến sau thay bản trước — sửa/thu hồi), trả mảng tăng dần theo (createdAt, id).
 * message:updated / message:recalled không populate người gửi → giữ sender của bản đã có.
 */
export function mergeMessages(current: readonly Message[], incoming: readonly Message[]): Message[] {
  const byId = new Map(current.map((m) => [m.id, m]));
  for (const m of incoming) {
    const prev = byId.get(m.id);
    byId.set(m.id, prev && !m.sender.displayName ? { ...m, sender: prev.sender } : m);
  }
  return [...byId.values()].sort(compareMessageOrder);
}

const ageMs = (m: Message, serverNowMs: number) => serverNowMs - Date.parse(m.createdAt);
const ownLive = (m: Message, meId: string) => m.senderId === meId && m.recalledAt === null && m.type !== 'SYSTEM';

/** "Sửa": tin TEXT của mình, chưa thu hồi, trong 15 phút. */
export function canEdit(m: Message, meId: string, serverNowMs: number): boolean {
  return ownLive(m, meId) && m.type === 'TEXT' && ageMs(m, serverNowMs) < MESSAGE_EDIT_WINDOW_MS;
}

/** "Thu hồi": tin của mình (mọi loại trừ SYSTEM), chưa thu hồi, trong 24 giờ. */
export function canRecall(m: Message, meId: string, serverNowMs: number): boolean {
  return ownLive(m, meId) && ageMs(m, serverNowMs) < MESSAGE_RECALL_WINDOW_MS;
}

/** Tương thích: còn ít nhất một thao tác của chủ tin. */
export function canEditOrRecall(m: Message, meId: string, serverNowMs: number): boolean {
  return canEdit(m, meId, serverNowMs) || canRecall(m, meId, serverNowMs);
}

/** Menu tin có ít nhất một mục: "Trả lời"/"Sao chép" (chưa thu hồi) hoặc "Sửa"/"Thu hồi". */
export function hasMessageActions(m: Message, meId: string, serverNowMs: number): boolean {
  return (m.recalledAt === null && m.type !== 'SYSTEM') || canEditOrRecall(m, meId, serverNowMs);
}
