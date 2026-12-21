// client/src/features/chat/Composer.tsx — ô soạn tin:
// - Enter gửi (trừ khi đang IME composition — bộ gõ tiếng Việt), Shift+Enter xuống dòng, Esc hủy sửa/trả lời / bỏ focus.
// - ↑ khi ô trống → sửa tin TEXT cuối của mình còn trong 15 phút.
// - Nút Gửi disabled khi rỗng sau chuẩn hóa hoặc > MESSAGE_MAX_LENGTH code point; bộ đếm hiện khi còn ≤ 200 ký tự.
// - Nút đính kèm: chọn ảnh/tệp → tải lên rồi gửi (kèm trả lời nếu đang trả lời).
// - Thanh "Đang trả lời {tên}" khi chọn "Trả lời" trên một tin.
// - Nháp lưu sessionStorage['hustalo.draft.{conversationId}'].
// - Typing: typing:start throttle 3 s khi gõ; typing:stop khi gửi, xóa hết hoặc blur (không gửi khi đang sửa).
import { Paperclip, SendHorizontal, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { IconButton } from '../../components/ui/IconButton';
import { Spinner } from '../../components/ui/Spinner';
import { vi } from '../../i18n/vi';
import { MESSAGE_MAX_LENGTH, countCodePoints, normalizeMessageText, type Message } from '../../lib/api/contract';
import { EmojiPicker } from './EmojiPicker';
import { messageSnippet } from './MessageContent';
import { useTypingEmitter } from './useTypingEmitter';

export const COUNTER_THRESHOLD = 200;
const MAX_ROWS = 6;
const draftKey = (id: string) => `hustalo.draft.${id}`;

function readDraft(id: string): string {
  try {
    return sessionStorage.getItem(draftKey(id)) ?? '';
  } catch {
    return '';
  }
}

function writeDraft(id: string, text: string): void {
  try {
    if (text) sessionStorage.setItem(draftKey(id), text);
    else sessionStorage.removeItem(draftKey(id));
  } catch {
    // sessionStorage bị chặn: bỏ qua nháp.
  }
}

export interface ComposerProps {
  conversationId: string;
  editing: Message | null;
  replyingTo: Message | null;
  /** Tin cuối của mình còn sửa được (↑ khi ô trống). */
  lastEditable: Message | null;
  uploading: boolean;
  onSend: (text: string, replyTo: Message | null) => Promise<boolean>;
  onSendFile: (file: File, replyTo: Message | null) => Promise<boolean>;
  onStartEdit: (m: Message) => void;
  onSaveEdit: (m: Message, text: string) => Promise<boolean>;
  onCancelEdit: () => void;
  onCancelReply: () => void;
}

export function Composer({
  conversationId,
  editing,
  replyingTo,
  lastEditable,
  uploading,
  onSend,
  onSendFile,
  onStartEdit,
  onSaveEdit,
  onCancelEdit,
  onCancelReply,
}: ComposerProps) {
  const [text, setText] = useState(() => readDraft(conversationId));
  const ref = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const typing = useTypingEmitter(conversationId);

  useEffect(() => {
    if (editing) {
      setText(editing.content ?? '');
      ref.current?.focus();
    }
  }, [editing]);

  useEffect(() => {
    if (replyingTo) ref.current?.focus();
  }, [replyingTo]);

  useEffect(() => {
    if (!editing) writeDraft(conversationId, text);
  }, [conversationId, text, editing]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    const line = parseFloat(getComputedStyle(el).lineHeight) || 24;
    el.style.height = `${String(Math.min(el.scrollHeight, line * MAX_ROWS + 16))}px`;
  }, [text]);

  const length = countCodePoints(normalizeMessageText(text));
  const remaining = MESSAGE_MAX_LENGTH - length;
  const canSend = length > 0 && remaining >= 0;

  const cancelEdit = () => {
    setText(readDraft(conversationId));
    onCancelEdit();
  };

  const insertEmoji = (emoji: string) => {
    const el = ref.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    const next = text.slice(0, start) + emoji + text.slice(end);
    setText(next);
    if (!editing) typing.onInput(next);
    const caret = start + emoji.length;
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(caret, caret);
    });
  };

  const submit = async () => {
    if (!canSend) return;
    if (editing) {
      const ok = await onSaveEdit(editing, text);
      if (ok) cancelEdit();
      return;
    }
    const value = text;
    const reply = replyingTo;
    setText('');
    typing.stop();
    onCancelReply();
    const ok = await onSend(value, reply);
    if (!ok) setText(value);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void submit();
    } else if (e.key === 'Escape') {
      if (editing) cancelEdit();
      else if (replyingTo) onCancelReply();
      else e.currentTarget.blur();
    } else if (e.key === 'ArrowUp' && text === '' && !editing && lastEditable) {
      e.preventDefault();
      onStartEdit(lastEditable);
    }
  };

  return (
    <div className="border-t border-border bg-surface-2/95 px-2 pt-2 pb-[max(8px,var(--safe-bottom))] backdrop-blur-md md:px-4">
      {editing ? (
        <div className="mb-1 flex items-center justify-between rounded-md bg-surface-3 px-3 py-1 text-sm">
          <span>{vi.chat.editing}</span>
          <IconButton label={vi.common.cancel} icon={<X size={16} aria-hidden="true" />} onClick={cancelEdit} />
        </div>
      ) : replyingTo ? (
        <div className="mb-1 flex items-center justify-between gap-2 rounded-md bg-surface-3 px-3 py-1 text-sm">
          <span className="flex min-w-0 flex-col">
            <span className="font-medium">{vi.chat.replyingTo(replyingTo.sender.displayName)}</span>
            <span dir="auto" className="truncate text-text-secondary">
              {messageSnippet(replyingTo)}
            </span>
          </span>
          <IconButton label={vi.chat.cancelReply} icon={<X size={16} aria-hidden="true" />} onClick={onCancelReply} />
        </div>
      ) : null}
      <div className="flex items-end gap-2">
        {editing ? null : (
          <>
            <input
              ref={fileRef}
              type="file"
              className="hidden"
              aria-hidden="true"
              tabIndex={-1}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                const reply = replyingTo;
                onCancelReply();
                void onSendFile(file, reply);
              }}
            />
            <IconButton
              label={uploading ? vi.chat.uploading : vi.chat.attach}
              icon={uploading ? <Spinner size={18} /> : <Paperclip size={20} aria-hidden="true" />}
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
            />
          </>
        )}
        <EmojiPicker onSelect={insertEmoji} />
        <textarea
          ref={ref}
          rows={1}
          value={text}
          dir="auto"
          aria-label={vi.chat.composerLabel}
          placeholder={vi.chat.composerPlaceholder}
          onChange={(e) => {
            setText(e.target.value);
            if (!editing) typing.onInput(e.target.value);
          }}
          onBlur={typing.stop}
          onKeyDown={onKeyDown}
          className="min-h-[44px] flex-1 resize-none rounded-md border border-border bg-surface px-3 py-2 text-base text-text outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
        />
        <IconButton
          label={vi.chat.send}
          icon={<SendHorizontal size={20} aria-hidden="true" />}
          disabled={!canSend}
          onClick={() => void submit()}
        />
      </div>
      {remaining <= COUNTER_THRESHOLD ? (
        <p className={`mt-1 text-right text-xs ${remaining < 0 ? 'text-danger' : 'text-text-secondary'}`}>
          {vi.chat.counter(length)}
        </p>
      ) : null}
    </div>
  );
}
