// client/src/features/conversations/summary.ts — tên, preview, tên truy cập của một dòng danh sách chat.
import type { ConversationSummary } from '../../lib/api/contract';
import { vi } from '../../i18n/vi';

export const conversationName = (c: ConversationSummary): string =>
  c.type === 'GROUP' ? (c.title ?? '') : (c.peer?.displayName ?? '');

export const conversationAvatar = (c: ConversationSummary): string | null =>
  c.type === 'GROUP' ? c.avatarUrl : (c.peer?.avatarUrl ?? null);

export function previewOf(c: ConversationSummary, meId: string): string {
  const m = c.lastMessage;
  if (!m) return vi.conversations.noMessages;
  const sender = c.members.find((x) => x.userId === m.senderId)?.user.displayName;
  const prefix =
    m.senderId === meId
      ? vi.conversations.youPrefix
      : c.type === 'GROUP' && sender
        ? vi.conversations.senderPrefix(sender)
        : '';
  if (m.recalledAt) return `${prefix}${vi.conversations.revoked}`;
  return `${prefix}${m.preview ?? ''}`;
}

export function rowLabel(c: ConversationSummary, meId: string): string {
  const parts = [conversationName(c)];
  if (c.hasUnread) parts.push(vi.conversations.unread);
  parts.push(previewOf(c, meId));
  return parts.join(', ');
}
