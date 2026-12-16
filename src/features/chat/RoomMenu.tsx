// client/src/features/chat/RoomMenu.tsx — menu ⋯ của phòng chat.
// GROUP: "Thành viên" (xem; trưởng nhóm thêm/xóa), "Đổi tên nhóm" (chỉ trưởng nhóm — server yêu cầu OWNER).
// DIRECT: "Kết bạn" (khi chưa là bạn và chưa có lời mời), "Chặn" / "Bỏ chặn" (POST|DELETE /friendships/users/:id/block —
// server không trả trạng thái chặn nên cả hai mục đều có, kết quả báo bằng toast).
import { useState } from 'react';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Menu, type MenuItem } from '../../components/ui/Menu';
import { vi } from '../../i18n/vi';
import type { Conversation } from '../../lib/api/contract';
import { useAuthStore } from '../../stores/auth.store';
import { useFriendActions, useFriendRequests, useFriends, useSentRequests } from '../friends/friends.api';
import { MemberManagerDialog } from '../groups/MemberManagerDialog';
import { RenameGroupDialog } from '../groups/RenameGroupDialog';

function DirectMenu({ peerId, peerName }: { peerId: string; peerName: string }) {
  const friends = useFriends();
  const requests = useFriendRequests();
  const sent = useSentRequests();
  const actions = useFriendActions();
  const [confirmBlock, setConfirmBlock] = useState(false);
  const isFriend = friends.data?.some((f) => f.other?.id === peerId) ?? false;
  const incoming = requests.data?.find((f) => f.requesterId === peerId);
  const items: MenuItem[] = [];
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

export function RoomMenu({ conversation }: { conversation: Conversation }) {
  const meId = useAuthStore((s) => s.user?.id ?? '');
  const [dialog, setDialog] = useState<'members' | 'rename' | null>(null);
  if (conversation.type === 'DIRECT') {
    const peer = conversation.members.find((m) => m.userId !== meId)?.user;
    if (!peer) return null;
    return <DirectMenu peerId={peer.id} peerName={peer.displayName} />;
  }

  const isOwner = conversation.members.find((m) => m.userId === meId)?.role === 'OWNER';
  const items: MenuItem[] = [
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
  ];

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
    </>
  );
}
