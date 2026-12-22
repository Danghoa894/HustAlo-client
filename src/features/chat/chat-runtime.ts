// client/src/features/chat/chat-runtime.ts — phần realtime của chat chạy suốt phiên:
// - Outbox (IndexedDB) gửi `message:send` (ACK { ok, data: tin đã lưu }) → hợp nhất vào Q['messages', id].
// - `message:new` / `message:updated` / `message:recalled` (document tin của server) → cache + dòng danh sách;
//   tin của người khác → `message:delivered`. Hội thoại chưa có trong danh sách → tải lại danh sách.
// - `message:delivered` / `message:seen` { conversationId, messageId, userId } → cursor thành viên trong
//   Q['conversation', id]; chính mình đọc ở tab khác → bỏ đánh dấu chưa đọc.
// - connect/reconnect → xả outbox + sync debounce (tải trang mới nhất cho phòng đang mở, bỏ cache phòng khác, tải lại
//   danh sách); máy thức dậy → sync; tab hiện lại / online → xả outbox.
import type { QueryClient } from '@tanstack/react-query';
import { vi } from '../../i18n/vi';
import { EVENTS, type Message } from '../../lib/api/contract';
import { previewText, toMessage } from '../../lib/api/mappers';
import { Outbox } from '../../lib/outbox/outbox';
import { idbStorage, memoryStorage, type OutboxStorage } from '../../lib/outbox/outbox.db';
import { emitFireAndForget, emitWithAck } from '../../lib/socket/emit';
import { socket } from '../../lib/socket/socket';
import { createSyncScheduler, watchResume } from '../../lib/socket/sync';
import { notifyIncomingMessage } from '../../lib/sound/notify-sound';
import { recordServerTime } from '../../lib/time/server-clock';
import { useChatStore } from '../../stores/chat.store';
import { useOutboxStore } from '../../stores/outbox.store';
import { useTypingStore } from '../../stores/typing.store';
import { useUiStore } from '../../stores/ui.store';
import { findSummary, patchMemberCursor, patchSummary } from '../conversations/cache';
import { conversationKeys } from '../conversations/conversations.api';
import { mergeIntoCache, syncLatest } from './messages.api';

const LIVE_PREVIEW_CHARS = 100;

interface CursorPayload {
  conversationId: string;
  messageId: string;
  userId: string;
}

let current: Outbox | null = null;

/** Outbox của phiên hiện tại (null khi chưa đăng nhập). */
export const getOutbox = (): Outbox | null => current;

function hasIndexedDb(): boolean {
  try {
    return typeof indexedDB !== 'undefined';
  } catch {
    return false;
  }
}

export interface ChatRuntimeOptions {
  queryClient: QueryClient;
  meId: string;
  storage?: OutboxStorage;
}

export function startChatRuntime({ queryClient, meId, storage }: ChatRuntimeOptions): () => void {
  const listChanged = () => {
    void queryClient.invalidateQueries({ queryKey: conversationKeys.list, exact: true });
  };

  /** Tin mới nhất của hội thoại → dòng danh sách (sắp lại); hội thoại lạ → tải lại danh sách. */
  const touchList = (m: Message) => {
    const isOpen = useChatStore.getState().openConversationId === m.conversationId;
    const prev = findSummary(queryClient, m.conversationId);
    if (prev?.lastMessage?.id === m.id) return;
    const found = patchSummary(
      queryClient,
      m.conversationId,
      {
        lastMessage: {
          id: m.id,
          senderId: m.senderId,
          type: m.type,
          preview: previewText(m),
          createdAt: m.createdAt,
          recalledAt: m.recalledAt,
        },
        lastMessageAt: m.createdAt,
        ...(m.senderId === meId ? { hasUnread: false } : isOpen ? {} : { hasUnread: true }),
      },
      true,
    );
    if (!found) listChanged();
  };

  /** Sửa / thu hồi: dòng danh sách chỉ đổi khi đó là tin cuối. */
  const touchChanged = (m: Message) => {
    const prev = findSummary(queryClient, m.conversationId);
    if (prev?.lastMessage?.id !== m.id) return;
    patchSummary(queryClient, m.conversationId, {
      lastMessage: { ...prev.lastMessage, preview: previewText(m), recalledAt: m.recalledAt },
    });
  };

  const delivered = (m: Message) => {
    if (m.senderId === meId) return;
    emitFireAndForget(EVENTS.MESSAGE_DELIVERED, { conversationId: m.conversationId, messageId: m.id });
  };

  const outbox = new Outbox({
    userId: meId,
    storage: storage ?? (hasIndexedDb() ? idbStorage() : memoryStorage()),
    send: async (item) => {
      const res = await emitWithAck(EVENTS.MESSAGE_SEND, {
        clientMessageId: item.clientMessageId,
        conversationId: item.conversationId,
        type: item.type,
        ...(item.content ? { content: item.content } : {}),
        ...(item.file ? { file: item.file } : {}),
        ...(item.replyToMessageId ? { replyToMessageId: item.replyToMessageId } : {}),
      });
      return res.ok ? { ok: true, data: toMessage(res.data) } : res;
    },
    isOnline: () => socket.connected,
    onSent: (_item, message) => {
      recordServerTime(message.createdAt);
      mergeIntoCache(queryClient, message.conversationId, [message]);
      touchList(message);
    },
    onFailed: (item, code) => {
      if (code === 'CONVERSATION_FORBIDDEN' || code === 'CONVERSATION_NOT_FOUND') {
        void queryClient.invalidateQueries({ queryKey: conversationKeys.one(item.conversationId) });
      }
    },
    onChange: (items) => {
      useOutboxStore.getState().setItems([...items]);
    },
  });
  current = outbox;
  void outbox
    .load()
    .then(() => {
      outbox.flush();
    })
    .catch(() => undefined);

  const sync = createSyncScheduler(async (isCurrent) => {
    const openId = useChatStore.getState().openConversationId;
    queryClient.removeQueries({
      queryKey: ['messages'],
      predicate: (q) => q.queryKey[1] !== openId,
    });
    listChanged();
    if (!openId) return;
    const missed = await syncLatest(queryClient, openId);
    if (!isCurrent()) return;
    const lastFromOther = missed.filter((m) => m.senderId !== meId).at(-1);
    if (lastFromOther) delivered(lastFromOther);
  });

  const onNew = (raw: unknown) => {
    const m = toMessage(raw);
    if (!m.id || !m.conversationId) return;
    recordServerTime(m.createdAt);
    delivered(m);
    useTypingStore.getState().setTyping(m.conversationId, m.senderId, false); // tin mới từ người đang gõ → ẩn
    mergeIntoCache(queryClient, m.conversationId, [m]);
    touchList(m);
    if (m.senderId === meId) return;
    const ui = useUiStore.getState();
    const inCurrentRoom = useChatStore.getState().openConversationId === m.conversationId;
    const snippet = (previewText(m) ?? '').slice(0, LIVE_PREVIEW_CHARS);
    notifyIncomingMessage(m.sender.displayName, snippet, inCurrentRoom);
    if (inCurrentRoom) {
      ui.announce(vi.chat.liveNewHere(m.sender.displayName, snippet));
    } else {
      ui.announce(vi.chat.liveNewElsewhere(m.sender.displayName));
    }
  };

  const onChanged = (raw: unknown) => {
    const m = toMessage(raw);
    if (!m.id || !m.conversationId) return;
    mergeIntoCache(queryClient, m.conversationId, [m]);
    touchChanged(m);
  };

  const onDelivered = (p: CursorPayload) => {
    patchMemberCursor(queryClient, p.conversationId, p.userId, { lastDeliveredMessageId: p.messageId });
  };

  const onSeen = (p: CursorPayload) => {
    patchMemberCursor(queryClient, p.conversationId, p.userId, {
      lastReadMessageId: p.messageId,
      lastDeliveredMessageId: p.messageId,
    });
    if (p.userId === meId) {
      patchSummary(queryClient, p.conversationId, { hasUnread: false, myLastReadMessageId: p.messageId });
    }
  };

  const onConnect = () => {
    outbox.flush();
    sync.trigger();
  };

  socket.on(EVENTS.MESSAGE_NEW, onNew);
  socket.on(EVENTS.MESSAGE_UPDATED, onChanged);
  socket.on(EVENTS.MESSAGE_RECALLED, onChanged);
  socket.on(EVENTS.MESSAGE_REACTED, onChanged);
  socket.on(EVENTS.MESSAGE_DELIVERED, onDelivered);
  socket.on(EVENTS.MESSAGE_SEEN, onSeen);
  socket.on('connect', onConnect);
  const stopResume = watchResume({
    onWake: () => {
      sync.trigger();
    },
    onVisible: () => {
      outbox.flush();
    },
  });

  return () => {
    socket.off(EVENTS.MESSAGE_NEW, onNew);
    socket.off(EVENTS.MESSAGE_UPDATED, onChanged);
    socket.off(EVENTS.MESSAGE_RECALLED, onChanged);
    socket.off(EVENTS.MESSAGE_REACTED, onChanged);
    socket.off(EVENTS.MESSAGE_DELIVERED, onDelivered);
    socket.off(EVENTS.MESSAGE_SEEN, onSeen);
    socket.off('connect', onConnect);
    stopResume();
    sync.dispose();
    outbox.dispose();
    if (current === outbox) current = null;
    useOutboxStore.getState().setItems([]);
  };
}
