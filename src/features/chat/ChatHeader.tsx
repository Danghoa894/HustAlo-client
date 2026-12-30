// client/src/features/chat/ChatHeader.tsx — header phòng chat: ← (mobile), avatar, tên, dòng phụ "{n} thành viên"
// (GROUP) hoặc "Đang hoạt động" / lần truy cập cuối (DIRECT); nút tìm tin nhắn; nút gọi thoại / video (chỉ DIRECT —
// server gọi 1-1 theo receiverId; aria-disabled + tooltip khi thiếu HTTPS/WebRTC hoặc vừa bị giới hạn tốc độ).
// Mobile: tìm tin và thông tin hội thoại chuyển vào menu ⋯ để tên không bị các nút che mất.
import { ArrowLeft, Info, Phone, Search, Video } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Avatar } from '../../components/ui/Avatar';
import { vi } from '../../i18n/vi';
import { callSupport } from '../../lib/webrtc/support';
import { useEffect, useState } from 'react';
import { useAuthStore } from '../../stores/auth.store';
import { useCallStore } from '../../stores/call.store';
import { useCallActions } from '../calls/useCallController';
import { MOBILE_QUERY, useMediaQuery } from '../../lib/hooks/useMediaQuery';
import { serverNow } from '../../lib/time/server-clock';
import { OnlineDot } from '../presence/OnlineDot';
import { formatLastSeen } from '../presence/presence-text';
import { usePresence } from '../presence/usePresence';
import type { Conversation, UserPublic } from '../../lib/api/contract';
import { IconButton } from '../../components/ui/IconButton';
import type { MenuItem } from '../../components/ui/Menu';
import { RoomMenu } from './RoomMenu';

function PresenceLine({ peer }: { peer: UserPublic | undefined }) {
  const p = usePresence(peer?.id, peer?.lastSeenAt ?? null);
  if (!p) return null;
  if (p.status === 'ONLINE') return <p className="text-sm text-text-secondary">{vi.presence.online}</p>;
  if (!p.lastSeenAt) return null;
  return <p className="text-sm text-text-secondary">{formatLastSeen(p.lastSeenAt, serverNow())}</p>;
}

/** ACK RATE_LIMITED → nút gọi disabled tới callBlockedUntil (ui_ux_spec.md §4.3); tự mở lại khi hết hạn. */
function useCallBlocked(): boolean {
  const until = useCallStore((s) => s.callBlockedUntil);
  const [, bump] = useState(0);
  const blocked = until !== null && Date.now() < until;
  useEffect(() => {
    if (!blocked) return;
    const t = setTimeout(
      () => {
        bump((n) => n + 1);
      },
      until - Date.now(), // blocked ⇒ until khác null
    );
    return () => {
      clearTimeout(t);
    };
  }, [blocked, until]);
  return blocked;
}

function CallButtons({ conversation, meId }: { conversation: Conversation; meId: string }) {
  const actions = useCallActions();
  const rateBlocked = useCallBlocked();
  const peer = conversation.members.find((m) => m.userId !== meId)?.user;
  if (conversation.type === 'GROUP' || !peer) return null;
  const support = callSupport();
  const reason = !support.ok
    ? support.reason === 'INSECURE_CONTEXT'
      ? vi.calls.insecure
      : vi.calls.unsupported
    : rateBlocked
      ? vi.calls.inviteError.RATE_LIMITED
      : null;
  const button = (callType: 'AUDIO' | 'VIDEO') => {
    const label = callType === 'VIDEO' ? vi.calls.callVideo(peer.displayName) : vi.calls.callVoice(peer.displayName);
    return (
      <button
        type="button"
        aria-label={label}
        title={reason ?? label}
        aria-disabled={reason ? true : undefined}
        onClick={() => {
          if (reason) return;
          void actions.startCall({
            conversationId: conversation.id,
            callType,
            peer: { id: peer.id, displayName: peer.displayName, avatarUrl: peer.avatarUrl },
          });
        }}
        className={`inline-flex h-11 w-11 items-center justify-center rounded-pill text-text hover:bg-surface-3 ${reason ? 'cursor-not-allowed opacity-50' : ''}`}
      >
        {callType === 'VIDEO' ? <Video size={20} aria-hidden="true" /> : <Phone size={20} aria-hidden="true" />}
      </button>
    );
  };
  return (
    <>
      {button('AUDIO')}
      {button('VIDEO')}
    </>
  );
}

export function roomName(c: Conversation, meId: string): string {
  if (c.type === 'GROUP') return c.title ?? '';
  return c.members.find((m) => m.userId !== meId)?.user.displayName ?? '';
}

export function roomAvatar(c: Conversation, meId: string): string | null {
  if (c.type === 'GROUP') return c.avatarUrl;
  return c.members.find((m) => m.userId !== meId)?.user.avatarUrl ?? null;
}

export function ChatHeader({
  conversation,
  onToggleSearch,
  infoOpen = false,
  onToggleInfo,
}: {
  conversation: Conversation;
  onToggleSearch: () => void;
  infoOpen?: boolean;
  onToggleInfo?: () => void;
}) {
  const meId = useAuthStore((s) => s.user?.id ?? '');
  const name = roomName(conversation, meId);
  const peer = conversation.type === 'GROUP' ? undefined : conversation.members.find((m) => m.userId !== meId)?.user;
  const peerId = peer?.id;
  const mobile = useMediaQuery(MOBILE_QUERY);
  const mobileItems: MenuItem[] = mobile
    ? [
        { label: vi.chat.searchMessages, onSelect: onToggleSearch },
        ...(onToggleInfo ? [{ label: vi.chat.infoPanel.toggle, onSelect: onToggleInfo }] : []),
      ]
    : [];
  return (
    <header className="sticky top-0 z-sticky flex items-center gap-1 border-b border-border bg-surface-2/90 px-2 pb-2 pt-[max(8px,var(--safe-top))] backdrop-blur-md md:gap-3 md:px-4">
      <Link
        to="/chats"
        aria-label={vi.chat.backToList}
        className="inline-flex h-11 w-11 items-center justify-center rounded-pill hover:bg-surface-3 md:hidden"
      >
        <ArrowLeft size={20} aria-hidden="true" />
      </Link>
      <span className="relative shrink-0">
        <Avatar name={name} src={roomAvatar(conversation, meId)} size={40} />
        <OnlineDot userId={peerId} />
      </span>
      <div className="ml-1 flex min-w-0 flex-1 flex-col md:ml-0">
        <h2 dir="auto" className="truncate text-md font-semibold text-text" tabIndex={-1}>
          {name}
        </h2>
        {conversation.type === 'GROUP' ? (
          <p className="text-sm text-text-secondary">{vi.chat.memberCount(conversation.memberCount)}</p>
        ) : (
          <PresenceLine peer={peer} />
        )}
      </div>
      {mobile ? null : (
        <IconButton
          label={vi.chat.searchMessages}
          icon={<Search size={20} aria-hidden="true" />}
          onClick={onToggleSearch}
        />
      )}
      <CallButtons conversation={conversation} meId={meId} />
      {onToggleInfo && !mobile ? (
        <IconButton
          label={vi.chat.infoPanel.toggle}
          icon={<Info size={20} aria-hidden="true" />}
          aria-pressed={infoOpen}
          onClick={onToggleInfo}
        />
      ) : null}
      <RoomMenu conversation={conversation} leadingItems={mobileItems} />
    </header>
  );
}
