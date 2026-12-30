// client/src/features/chat/RoomMenu.tsx — menu ⋯ của phòng chat.
// GROUP: "Thành viên" (xem; trưởng nhóm thêm/xóa), "Đổi tên nhóm" (chỉ trưởng nhóm — server yêu cầu OWNER).
// DIRECT: "Kết bạn" (khi chưa là bạn và chưa có lời mời), "Chặn" / "Bỏ chặn" (POST|DELETE /friendships/users/:id/block —
// server không trả trạng thái chặn nên cả hai mục đều có, kết quả báo bằng toast).
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Menu, type MenuItem } from '../../components/ui/Menu';
import { errorMessage } from '../../i18n/errors';
import { vi } from '../../i18n/vi';
import type { Conversation } from '../../lib/api/contract';
import { ApiError } from '../../lib/api/http';
import { useAuthStore } from '../../stores/auth.store';
import { useUiStore } from '../../stores/ui.store';
import { dropFromList } from '../conversations/cache';
import { conversationKeys, conversationsApi } from '../conversations/conversations.api';
import { useFriendActions, useFriendRequests, useFriends, useSentRequests } from '../friends/friends.api';
import { MemberManagerDialog } from '../groups/MemberManagerDialog';
import { RenameGroupDialog } from '../groups/RenameGroupDialog';

function DirectMenu({
  peerId,
  peerName,
  leadingItems,
}: {
  peerId: string;
  peerName: string;
  leadingItems: MenuItem[];
}) {
  const friends = useFriends();
  const requests = useFriendRequests();
  const sent = useSentRequests();
  const actions = useFriendActions();
  const [confirmBlock, setConfirmBlock] = useState(false);
  const isFriend = friends.data?.some((f) => f.other?.id === peerId) ?? false;
  const incoming = requests.data?.find((f) => f.requesterId === peerId);
  const items: MenuItem[] = [...leadingItems];
  if (incoming) {
    items.push({
      label: vi.friends.accept,
      onSelect: () => {
        actions.accept.mutate(incoming.id);
      },
    });
  } else if (!isFriend && !sent[peerId] && friends.isSuccess) {
    items.push({
      label: vi.friends.add,
      onSelect: () => {
        actions.send.mutate(peerId);
      },
    });
  }
  items.push(
    {
      label: vi.chat.block,
      danger: true,
      onSelect: () => {
        setConfirmBlock(true);
      },
    },
    {
      label: vi.chat.unblock,
      onSelect: () => {
        actions.unblock.mutate(peerId);
      },
    },
  );
  return (
    <>
      <Menu label={vi.chat.roomOptions} items={items} />
      <ConfirmDialog
        open={confirmBlock}
        title={vi.friends.confirmBlock(peerName)}
        confirmLabel={vi.chat.block}
        loading={actions.block.isPending}
        onCancel={() => {
          setConfirmBlock(false);
        }}
        onConfirm={() => {
          actions.block.mutate(peerId, {
            onSettled: () => {
              setConfirmBlock(false);
            },
          });
        }}
      />
    </>
  );
}

/** `leadingItems`: mục thêm ở đầu menu (ChatHeader dùng trên mobile). */
export function RoomMenu({
  conversation,
  leadingItems = [],
}: {
  conversation: Conversation;
  leadingItems?: MenuItem[];
}) {
  const meId = useAuthStore((s) => s.user?.id ?? '');
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const pushToast = useUiStore((s) => s.pushToast);
  const [dialog, setDialog] = useState<'members' | 'rename' | 'leave' | null>(null);
  const [leaving, setLeaving] = useState(false);
  if (conversation.type === 'DIRECT') {
    const peer = conversation.members.find((m) => m.userId !== meId)?.user;
    if (!peer) return null;
    return <DirectMenu peerId={peer.id} peerName={peer.displayName} leadingItems={leadingItems} />;
  }

  const isOwner = conversation.members.find((m) => m.userId === meId)?.role === 'OWNER';
  const items: MenuItem[] = [
    ...leadingItems,
    {
      label: isOwner ? vi.groups.manageMembers : vi.groups.viewMembers,
      onSelect: () => {
        setDialog('members');
      },
    },
    ...(isOwner
      ? [
          {
            label: vi.groups.rename,
            onSelect: () => {
              setDialog('rename');
            },
          },
        ]
      : []),
    {
      label: vi.groups.leave,
      danger: true,
      onSelect: () => {
        setDialog('leave');
      },
    },
  ];

  const onConfirmLeave = () => {
    setLeaving(true);
    void conversationsApi
      .leaveGroup(conversation.id)
      .then(() => {
        void dropFromList(queryClient, conversation.id);
        queryClient.removeQueries({ queryKey: conversationKeys.one(conversation.id) });
        pushToast('success', vi.groups.left);
        setDialog(null);
        void navigate('/chats', { replace: true });
      })
      .catch((err: unknown) => {
        pushToast('error', errorMessage(err instanceof ApiError ? err.code : null));
        setDialog(null);
      })
      .finally(() => {
        setLeaving(false);
      });
  };

  return (
    <>
      <Menu label={vi.chat.roomOptions} items={items} />
      {dialog === 'members' ? (
        <MemberManagerDialog
          conversation={conversation}
          onClose={() => {
            setDialog(null);
          }}
        />
      ) : null}
      {dialog === 'rename' ? (
        <RenameGroupDialog
          conversation={conversation}
          onClose={() => {
            setDialog(null);
          }}
        />
      ) : null}
      <ConfirmDialog
        open={dialog === 'leave'}
        title={isOwner ? vi.groups.confirmLeaveOwner : vi.groups.confirmLeave}
        confirmLabel={vi.groups.leave}
        loading={leaving}
        onCancel={() => {
          setDialog(null);
        }}
        onConfirm={onConfirmLeave}
      />
    </>
  );
}
