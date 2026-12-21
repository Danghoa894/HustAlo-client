// client/src/features/chat/ChatRoomPane.tsx — khung phòng chat:
// - id không khớp ^[a-f0-9]{24}$ hoặc 404 → RoomNotFound; 403 CONVERSATION_FORBIDDEN → "Bạn không còn là thành viên…";
//   lỗi khác (429, mạng, 5xx) → thông báo lỗi + "Thử lại" (không báo nhầm là không tồn tại).
// - Q['conversation', id]; vào room bằng conversation:join khi socket đã kết nối (server đã tự cho vào mọi room lúc
//   kết nối, join lại để chắc chắn với hội thoại vừa tạo), rời bằng conversation:leave.
// - Bị xóa khỏi nhóm khi đang mở (conversation:member_removed với userId = mình) → modal → /chats.
// - MessageList + Composer (trả lời, đính kèm, sửa); phòng đang mở ghi vào chat.store để sync sau reconnect;
//   useReadReceipts gửi message:seen khi tab hiển thị; ô tìm tin nhắn bật từ header.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { Spinner } from '../../components/ui/Spinner';
import { errorMessage } from '../../i18n/errors';
import { vi } from '../../i18n/vi';
import { EVENTS, type Conversation, type Message } from '../../lib/api/contract';
import { ApiError, NetworkError } from '../../lib/api/http';
import { emitWithAck } from '../../lib/socket/emit';
import { socket } from '../../lib/socket/socket';
import { serverNow } from '../../lib/time/server-clock';
import { useAuthStore } from '../../stores/auth.store';
import { useChatStore } from '../../stores/chat.store';
import { useOutboxStore } from '../../stores/outbox.store';
import { useSocketStore } from '../../stores/socket.store';
import { findSummary } from '../conversations/cache';
import { conversationKeys, conversationsApi } from '../conversations/conversations.api';
import { ChatHeader, roomAvatar, roomName } from './ChatHeader';
import { Composer } from './Composer';
import { ConversationInfoPanel } from './ConversationInfoPanel';
import { MessageList } from './MessageList';
import { MessageSearchPanel } from './MessageSearchPanel';
import { RoomNotFound } from './RoomNotFound';
import { TypingIndicator } from './TypingIndicator';
import { canEdit } from './message-state';
import { useMessages } from './useMessages';
import { useReadReceipts } from './useReadReceipts';
import { useMessageMutations, useSendMessage } from './useSendMessage';

export const CONVERSATION_ID_PATTERN = /^[a-f0-9]{24}$/;

function Room({ id }: { id: string }) {
  const meId = useAuthStore((s) => s.user?.id ?? '');
  const connected = useSocketStore((s) => s.connectionState === 'connected');
  const navigate = useNavigate();
  const [removedFrom, setRemovedFrom] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const q = useQuery({ queryKey: conversationKeys.one(id), queryFn: () => conversationsApi.get(id) });
  const title = q.data ? roomName(q.data, meId) : '';

  useEffect(() => {
    if (!connected) return;
    emitWithAck(EVENTS.CONVERSATION_JOIN, { conversationId: id }).catch(() => undefined);
    return () => {
      emitWithAck(EVENTS.CONVERSATION_LEAVE, { conversationId: id }).catch(() => undefined);
    };
  }, [id, connected]);

  useEffect(() => {
    const onRemoved = (p: { conversationId: string; userId: string }) => {
      if (p.conversationId === id && p.userId === meId) setRemovedFrom(title);
    };
    socket.on(EVENTS.CONVERSATION_MEMBER_REMOVED, onRemoved);
    return () => {
      socket.off(EVENTS.CONVERSATION_MEMBER_REMOVED, onRemoved);
    };
  }, [id, meId, title]);

  if (removedFrom !== null) {
    const leave = () => {
      void navigate('/chats', { replace: true });
    };
    return (
      <Modal
        open
        title={vi.chat.removedFromGroup(removedFrom)}
        onClose={leave}
        footer={<Button onClick={leave}>{vi.common.close}</Button>}
      >
        {null}
      </Modal>
    );
  }
  if (q.isPending) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner label={vi.app.loading} />
      </div>
    );
  }
  if (q.isError) {
    const err = q.error;
    if (err instanceof ApiError && (err.status === 404 || err.status === 403 || err.status === 400)) {
      return <RoomNotFound notMember={err.code === 'CONVERSATION_FORBIDDEN'} />;
    }
    return (
      <div role="alert" className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-text-secondary">
          {err instanceof NetworkError
            ? vi.connection.offline
            : errorMessage(err instanceof ApiError ? err.code : null)}
        </p>
        <Button
          variant="secondary"
          loading={q.isFetching}
          onClick={() => {
            void q.refetch();
          }}
        >
          {vi.common.retry}
        </Button>
      </div>
    );
  }
  return (
    <section aria-label={title} className="flex h-full flex-col">
      <ChatHeader
        conversation={q.data}
        infoOpen={infoOpen}
        onToggleSearch={() => {
          setSearchOpen((v) => !v);
        }}
        onToggleInfo={() => {
          setInfoOpen((v) => !v);
        }}
      />
      {searchOpen ? (
        <MessageSearchPanel
          conversationId={id}
          onClose={() => {
            setSearchOpen(false);
          }}
        />
      ) : null}
      <RoomBody
        conversation={q.data}
        meId={meId}
        title={title}
        infoOpen={infoOpen}
        onCloseInfo={() => {
          setInfoOpen(false);
        }}
      />
    </section>
  );
}

function RoomBody({
  conversation,
  meId,
  title,
  infoOpen,
  onCloseInfo,
}: {
  conversation: Conversation;
  meId: string;
  title: string;
  infoOpen: boolean;
  onCloseInfo: () => void;
}) {
  const id = conversation.id;
  const queryClient = useQueryClient();
  const { query, loadOlder, loadingOlder, olderError } = useMessages(id);
  const { sendText, sendFile, uploading } = useSendMessage(id);
  const { edit, recall, react } = useMessageMutations(id);
  const [editing, setEditing] = useState<Message | null>(null);
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  // Cursor đọc lúc mở phòng: ngăn "Tin nhắn chưa đọc" đứng yên dù đọc tới đâu trong lúc đang mở.
  const [unreadAfterId] = useState(() => {
    const s = findSummary(queryClient, id);
    return s?.hasUnread ? (s.myLastReadMessageId ?? '') : null;
  });
  const messages = query.data?.items ?? [];
  const hasPending = useOutboxStore((st) => st.items.some((i) => i.conversationId === id));
  useReadReceipts(id, messages, meId);

  useEffect(() => {
    useChatStore.getState().setOpenConversation(id);
    return () => {
      if (useChatStore.getState().openConversationId === id) useChatStore.getState().setOpenConversation(null);
    };
  }, [id]);

  const lastEditable = messages.filter((m) => canEdit(m, meId, serverNow())).at(-1) ?? null;

  let body;
  if (query.isPending) {
    body = (
      <div className="flex min-h-0 flex-1 items-center justify-center">
        <Spinner label={vi.app.loading} />
      </div>
    );
  } else if (query.isError) {
    body = (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 text-sm text-text-secondary">
        <span>{vi.chat.loadError}</span>
        <Button variant="secondary" onClick={() => void query.refetch()}>
          {vi.chat.retry}
        </Button>
      </div>
    );
  } else if (messages.length === 0 && !hasPending && conversation.type !== 'GROUP') {
    body = (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 text-text-secondary">
        <Avatar name={title} src={roomAvatar(conversation, meId)} size={64} />
        <p className="text-base font-medium text-text">{title}</p>
        <p className="text-sm">{vi.chat.sayHello(title)}</p>
      </div>
    );
  } else {
    body = (
      <MessageList
        conversation={conversation}
        meId={meId}
        messages={messages}
        hasOlder={query.data.nextBefore !== null}
        loadingOlder={loadingOlder}
        olderError={olderError}
        unreadAfterId={unreadAfterId}
        editingId={editing?.id ?? null}
        onLoadOlder={loadOlder}
        onEdit={(m) => {
          setReplyingTo(null);
          setEditing(m);
        }}
        onRecall={(m) => recall(m.id)}
        onReply={(m) => {
          setEditing(null);
          setReplyingTo(m);
        }}
        onReact={(m, emoji) => {
          void react(m.id, emoji);
        }}
      />
    );
  }

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden">
      <div className={`flex min-h-0 min-w-0 flex-1 flex-col ${infoOpen ? 'hidden md:flex' : 'flex'}`}>
        {body}
        <TypingIndicator conversation={conversation} meId={meId} />
        <Composer
          key={id}
          conversationId={id}
          editing={editing}
          replyingTo={replyingTo}
          lastEditable={lastEditable}
          uploading={uploading}
          onSend={sendText}
          onSendFile={sendFile}
          onStartEdit={setEditing}
          onSaveEdit={(m, text) => edit(m.id, text)}
          onCancelEdit={() => {
            setEditing(null);
          }}
          onCancelReply={() => {
            setReplyingTo(null);
          }}
        />
      </div>
      {infoOpen ? (
        <ConversationInfoPanel conversation={conversation} meId={meId} messages={messages} onClose={onCloseInfo} />
      ) : null}
    </div>
  );
}

export function ChatRoomPane() {
  const { conversationId = '' } = useParams();
  if (!CONVERSATION_ID_PATTERN.test(conversationId)) return <RoomNotFound />;
  return <Room key={conversationId} id={conversationId} />;
}
