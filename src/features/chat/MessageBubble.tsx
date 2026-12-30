// client/src/features/chat/MessageBubble.tsx — bubble tin (TEXT/IMAGE/FILE): role="article", aria-label "{tên}, {giờ}";
// trích dẫn tin được trả lời (replyToMessageId) phía trên nội dung; thu hồi → placeholder nghiêng. Bubble outbox:
// PENDING mờ 70% + 🕒, FAILED ⚠ + "Thử lại"/"Xóa" (lỗi vĩnh viễn như CONVERSATION_FORBIDDEN chỉ "Xóa").
// Menu tin mở bằng nhấn giữ 500 ms / chuột phải / Shift+F10 (useMessageMenuTrigger);
// `-webkit-touch-callout: none` chặn menu hệ thống iOS, `select-none` chỉ trong lúc nhấn giữ.
import { AlertCircle, FileText, Image as ImageIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Avatar } from '../../components/ui/Avatar';
import { errorMessage } from '../../i18n/errors';
import { vi } from '../../i18n/vi';
import type { Message } from '../../lib/api/contract';
import { PERMANENT_ERRORS } from '../../lib/outbox/outbox';
import type { OutboxItem } from '../../lib/outbox/outbox.db';
import { formatClock } from '../../lib/time/format';
import { serverNow } from '../../lib/time/server-clock';
import { MessageActions } from './MessageActions';
import { MessageContent, messageSnippet } from './MessageContent';
import { MessageMeta } from './MessageMeta';
import { MessageStatusIcon } from './MessageStatusIcon';
import { ReactionBar, ReactionPickerButton } from './ReactionBar';
import { hasMessageActions, type OwnStatus } from './message-state';
import { useMessageMenuTrigger } from './useMessageMenuTrigger';

const bubbleBase = 'max-w-[min(75%,560px)] rounded-bubble px-3.5 py-2 text-base shadow-sm';
const bubbleTone = (mine: boolean) =>
  mine
    ? 'bg-gradient-to-br from-bubble-out to-primary-hover text-bubble-on-out'
    : 'border border-border/60 bg-bubble-in text-text';

function ReplyQuote({ reply, mine }: { reply: Message | null; mine: boolean }) {
  return (
    <span
      className={`mb-1 block border-l-2 pl-2 text-sm ${mine ? 'border-bubble-on-out/60' : 'border-primary text-text-secondary'}`}
    >
      {reply ? (
        <>
          <span className="block font-medium">{reply.sender.displayName}</span>
          <span dir="auto" className="line-clamp-2 break-words">
            {messageSnippet(reply)}
          </span>
        </>
      ) : (
        <span className="italic">{vi.chat.replyUnavailable}</span>
      )}
    </span>
  );
}

export interface MessageBubbleProps {
  message: Message;
  /** Tin được trả lời (nếu đã tải); null khi tin này có replyToMessageId nhưng tin gốc chưa có trong cache. */
  replyTo: Message | null;
  meId: string;
  mine: boolean;
  first: boolean;
  last: boolean;
  showName: boolean;
  status: OwnStatus | null;
  editing: boolean;
  footer?: ReactNode;
  onEdit: (m: Message) => void;
  onRecall: (m: Message) => Promise<boolean>;
  onReply: (m: Message) => void;
  onReact?: (m: Message, emoji: string) => void;
}

export function MessageBubble({
  message: m,
  replyTo,
  meId,
  mine,
  first,
  last,
  showName,
  status,
  editing,
  footer,
  onEdit,
  onRecall,
  onReply,
  onReact,
}: MessageBubbleProps) {
  const time = formatClock(m.createdAt);
  const name = m.sender.displayName;
  const [menuOpen, setMenuOpen] = useState(false);
  const { pressing, handlers } = useMessageMenuTrigger({
    enabled: hasMessageActions(m, meId, serverNow()),
    onOpen: () => {
      setMenuOpen(true);
    },
  });
  return (
    <div className={`group flex items-end gap-2 px-4 ${first ? 'mt-2' : 'mt-0.5'} ${mine ? 'flex-row-reverse' : ''}`}>
      {!mine ? (
        <span className="w-8 shrink-0">{last ? <Avatar name={name} src={m.sender.avatarUrl} size={32} /> : null}</span>
      ) : null}
      <div
        role="article"
        aria-label={vi.chat.bubbleLabel(name, time)}
        tabIndex={0}
        data-message-id={m.id}
        {...handlers}
        className={`flex min-w-0 flex-col outline-none [-webkit-touch-callout:none] ${pressing ? 'select-none' : ''} ${mine ? 'items-end' : 'items-start'}`}
      >
        {showName ? <span className="px-1 text-xs font-medium text-text-secondary">{name}</span> : null}
        <div className={`flex items-center gap-1 ${mine ? 'flex-row-reverse' : ''}`}>
          <div title={time} className={`${bubbleBase} ${bubbleTone(mine)} ${editing ? 'ring-2 ring-primary' : ''}`}>
            {m.replyToMessageId && m.recalledAt === null ? <ReplyQuote reply={replyTo} mine={mine} /> : null}
            <MessageContent m={m} mine={mine} />
          </div>
          <MessageActions
            message={m}
            meId={meId}
            onEdit={onEdit}
            onRecall={onRecall}
            onReply={onReply}
            open={menuOpen}
            onOpenChange={setMenuOpen}
          />
          {onReact && m.recalledAt === null ? (
            <ReactionPickerButton
              mine={mine}
              onReact={(emoji) => {
                onReact(m, emoji);
              }}
            />
          ) : null}
        </div>
        {m.recalledAt === null && m.reactions && m.reactions.length > 0 ? (
          <ReactionBar
            reactions={m.reactions}
            meId={meId}
            mine={mine}
            {...(onReact
              ? {
                  onToggle: (emoji: string) => {
                    onReact(m, emoji);
                  },
                }
              : {})}
          />
        ) : null}
        <MessageMeta time={last ? time : null} edited={m.editedAt !== null && m.recalledAt === null}>
          {status && last ? <MessageStatusIcon status={status} /> : null}
        </MessageMeta>
        {footer}
      </div>
    </div>
  );
}

export function PendingBubble({
  item,
  onRetry,
  onRemove,
}: {
  item: OutboxItem;
  onRetry: () => void;
  onRemove: () => void;
}) {
  const failed = item.status === 'FAILED';
  const canRetry =
    failed && (item.error === null || item.error === 'USER_BLOCKED' || !PERMANENT_ERRORS.has(item.error));
  return (
    <div className="mt-2 flex flex-row-reverse items-end gap-2 px-4">
      <div
        role="article"
        aria-label={vi.chat.status[item.status === 'FAILED' ? 'FAILED' : 'PENDING']}
        className="flex min-w-0 flex-col items-end"
      >
        <div className={`${bubbleBase} ${bubbleTone(true)} ${failed ? '' : 'opacity-70'}`}>
          {item.file ? (
            <span className="flex items-center gap-2">
              {item.type === 'IMAGE' ? (
                <ImageIcon size={18} aria-hidden="true" />
              ) : (
                <FileText size={18} aria-hidden="true" />
              )}
              <span dir="auto" className="truncate">
                {item.file.name}
              </span>
            </span>
          ) : null}
          {item.content ? (
            <span dir="auto" className="bubble-text whitespace-pre-wrap break-words">
              {item.content}
            </span>
          ) : null}
        </div>
        <span className="mt-0.5 flex items-center gap-2 px-1 text-xs">
          {failed ? (
            <>
              <AlertCircle size={14} aria-hidden="true" className="text-danger" />
              {canRetry ? (
                <button type="button" onClick={onRetry} className="min-h-[24px] font-medium text-danger underline">
                  {vi.chat.retry}
                </button>
              ) : null}
              <button type="button" onClick={onRemove} className="min-h-[24px] text-text-secondary underline">
                {vi.chat.remove}
              </button>
            </>
          ) : (
            <MessageStatusIcon status="PENDING" />
          )}
        </span>
        {item.error === 'CONVERSATION_FORBIDDEN' ? (
          <span className="px-1 text-xs text-danger">{vi.chat.failedNotMember}</span>
        ) : null}
        {item.error === 'USER_BLOCKED' ? (
          <span className="px-1 text-xs text-danger">{errorMessage(item.error)}</span>
        ) : null}
      </div>
    </div>
  );
}
