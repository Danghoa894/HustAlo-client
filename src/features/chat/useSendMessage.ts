// client/src/features/chat/useSendMessage.ts — gửi tin qua outbox (`message:send`); outbox đầy → toast warning, nội
// dung giữ trong ô nhập. Tệp/ảnh: kiểm tra (≤ 25 MB, không phải tệp thực thi) → POST /uploads → gửi tin IMAGE (mime
// image/*) hoặc FILE kèm metadata server trả. Sửa: PATCH /messages/:id; thu hồi: POST /messages/:id/revoke — server
// phát message:updated / message:recalled cho cả phòng, kết quả REST được hợp nhất ngay vào cache.
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { errorMessage } from '../../i18n/errors';
import { vi } from '../../i18n/vi';
import {
  FORBIDDEN_FILE_PATTERN,
  MAX_FILE_SIZE_BYTES,
  normalizeMessageText,
  type Message,
} from '../../lib/api/contract';
import { ApiError } from '../../lib/api/http';
import { useUiStore } from '../../stores/ui.store';
import { getOutbox } from './chat-runtime';
import { mergeIntoCache, messagesApi } from './messages.api';

const codeOf = (err: unknown) => (err instanceof ApiError ? err.code : null);

/** Lý do không gửi được tệp (null = hợp lệ). */
export function fileProblem(file: File): string | null {
  if (FORBIDDEN_FILE_PATTERN.test(file.name)) return errorMessage('FILE_TYPE_NOT_ALLOWED');
  if (file.size > MAX_FILE_SIZE_BYTES) return vi.chat.fileTooLarge;
  if (file.size === 0) return vi.chat.fileEmpty;
  return null;
}

export function useSendMessage(conversationId: string) {
  const pushToast = useUiStore((s) => s.pushToast);
  const [uploading, setUploading] = useState(false);

  const sendText = useCallback(
    async (raw: string, replyTo?: Message | null): Promise<boolean> => {
      const outbox = getOutbox();
      if (!outbox) return false;
      const res = await outbox.enqueue(
        conversationId,
        normalizeMessageText(raw),
        replyTo ? { replyToMessageId: replyTo.id } : {},
      );
      if (res === 'FULL') {
        pushToast('warning', vi.chat.outboxFull);
        return false;
      }
      return true;
    },
    [conversationId, pushToast],
  );

  const sendFile = useCallback(
    async (file: File, replyTo?: Message | null): Promise<boolean> => {
      const outbox = getOutbox();
      if (!outbox) return false;
      const problem = fileProblem(file);
      if (problem) {
        pushToast('error', problem);
        return false;
      }
      setUploading(true);
      try {
        const uploaded = await messagesApi.upload(file);
        const res = await outbox.enqueue(conversationId, '', {
          type: uploaded.mimeType.startsWith('image/') ? 'IMAGE' : 'FILE',
          file: { url: uploaded.url, name: uploaded.name, mimeType: uploaded.mimeType, size: uploaded.size },
          ...(replyTo ? { replyToMessageId: replyTo.id } : {}),
        });
        if (res === 'FULL') {
          pushToast('warning', vi.chat.outboxFull);
          return false;
        }
        return true;
      } catch (err) {
        pushToast('error', errorMessage(codeOf(err)));
        return false;
      } finally {
        setUploading(false);
      }
    },
    [conversationId, pushToast],
  );

  return { sendText, sendFile, uploading };
}

export function useMessageMutations(conversationId: string) {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((s) => s.pushToast);
  const handle = useCallback(
    async (run: () => Promise<Message>): Promise<boolean> => {
      try {
        const m = await run();
        mergeIntoCache(queryClient, conversationId, [m]);
        return true;
      } catch (err) {
        pushToast('error', errorMessage(codeOf(err)));
        return false;
      }
    },
    [queryClient, conversationId, pushToast],
  );
  const edit = useCallback(
    (messageId: string, raw: string) => handle(() => messagesApi.edit(messageId, normalizeMessageText(raw))),
    [handle],
  );
  const recall = useCallback((messageId: string) => handle(() => messagesApi.recall(messageId)), [handle]);
  const react = useCallback(
    (messageId: string, emoji: string) => handle(() => messagesApi.react(messageId, emoji)),
    [handle],
  );
  return { edit, recall, react };
}
