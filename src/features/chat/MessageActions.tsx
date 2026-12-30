// client/src/features/chat/MessageActions.tsx — menu "Trả lời", "Sao chép", "Sửa", "Thu hồi" của bubble.
// "Sửa" (tin TEXT của mình, ≤ 15 phút) và "Thu hồi" (tin của mình, ≤ 24 giờ) theo giờ server ước lượng; "Thu hồi" hỏi
// xác nhận. `open`/`onOpenChange`: MessageBubble mở menu bằng nhấn giữ, chuột phải, Shift+F10.
// Nút MoreHorizontal hiện khi hover/focus; menu đang mở thì nút cũng hiện (focus nằm trong menu).
import { useState } from 'react';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Menu, type MenuItem } from '../../components/ui/Menu';
import { vi } from '../../i18n/vi';
import type { Message } from '../../lib/api/contract';
import { serverNow } from '../../lib/time/server-clock';
import { canEdit, canRecall } from './message-state';

export interface MessageActionsProps {
  message: Message;
  meId: string;
  onEdit: (m: Message) => void;
  onRecall: (m: Message) => Promise<boolean>;
  onReply: (m: Message) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function MessageActions({ message, meId, onEdit, onRecall, onReply, open, onOpenChange }: MessageActionsProps) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const now = serverNow();
  const items: MenuItem[] = [];
  const live = message.recalledAt === null && message.type !== 'SYSTEM';
  if (live) {
    items.push({
      label: vi.chat.reply,
      onSelect: () => {
        onReply(message);
      },
    });
  }
  if (live && message.content) {
    items.push({
      label: vi.chat.copy,
      onSelect: () => {
        if (typeof navigator.clipboard === 'object') {
          void navigator.clipboard.writeText(message.content ?? '').catch(() => undefined);
        }
      },
    });
  }
  if (canEdit(message, meId, now)) {
    items.push({
      label: vi.chat.edit,
      onSelect: () => {
        onEdit(message);
      },
    });
  }
  if (canRecall(message, meId, now)) {
    items.push({
      label: vi.chat.recall,
      danger: true,
      onSelect: () => {
        setConfirm(true);
      },
    });
  }
  if (items.length === 0) return null;
  return (
    <>
      <span
        className={`${open ? 'opacity-100' : 'opacity-0'} transition-opacity focus-within:opacity-100 group-hover:opacity-100`}
      >
        <Menu
          label={vi.chat.messageActions}
          items={items}
          align={message.senderId === meId ? 'end' : 'start'}
          {...(open !== undefined ? { open } : {})}
          {...(onOpenChange ? { onOpenChange } : {})}
        />
      </span>
      <ConfirmDialog
        open={confirm}
        title={vi.chat.confirmRecall}
        confirmLabel={vi.chat.recall}
        loading={busy}
        onCancel={() => {
          setConfirm(false);
        }}
        onConfirm={() => {
          setBusy(true);
          void onRecall(message).finally(() => {
            setBusy(false);
            setConfirm(false);
          });
        }}
      />
    </>
  );
}
