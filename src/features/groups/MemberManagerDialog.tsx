// client/src/features/groups/MemberManagerDialog.tsx — "Thành viên ({n})": mọi thành viên xem danh sách; trưởng nhóm
// thêm (POST /conversations/:id/members, tối đa 49 người mỗi lần) và xóa (DELETE …/members/:userId, có xác nhận).
// Server phát conversation:member_added / member_removed → các máy khác tự tải lại.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { UserPlus } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Modal } from '../../components/ui/Modal';
import { vi } from '../../i18n/vi';
import { GROUP_ADD_BATCH_MAX, type Conversation, type Member, type UserPublic } from '../../lib/api/contract';
import { useAuthStore } from '../../stores/auth.store';
import { useUiStore } from '../../stores/ui.store';
import { FormError } from '../auth/FormError';
import { formErrorMessage } from '../auth/form';
import { syncConversation } from '../conversations/cache';
import { conversationKeys, conversationsApi } from '../conversations/conversations.api';
import { MemberRow } from './MemberRow';
import { UserPicker } from './UserPicker';

export function MemberManagerDialog({ conversation, onClose }: { conversation: Conversation; onClose: () => void }) {
  const meId = useAuthStore((s) => s.user?.id ?? '');
  const isOwner = conversation.members.find((m) => m.userId === meId)?.role === 'OWNER';
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<UserPublic[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Member | null>(null);
  const queryClient = useQueryClient();
  const pushToast = useUiStore((s) => s.pushToast);

  const add = useMutation({
    mutationFn: () =>
      conversationsApi.addMembers(
        conversation.id,
        picked.map((u) => u.id),
      ),
    onSuccess: async (conv) => {
      pushToast('success', vi.groups.added(picked.length));
      setPicked([]);
      setAdding(false);
      await syncConversation(queryClient, conv);
    },
    onError: (err) => {
      setError(formErrorMessage(err));
    },
  });
  const remove = useMutation({
    mutationFn: (member: Member) => conversationsApi.removeMember(conversation.id, member.userId),
    onSettled: async () => {
      setRemoving(null);
      await queryClient.invalidateQueries({ queryKey: conversationKeys.one(conversation.id) });
      await queryClient.invalidateQueries({ queryKey: conversationKeys.list, exact: true });
    },
    onError: (err) => {
      pushToast('error', formErrorMessage(err));
    },
  });

  return (
    <>
      <Modal open title={vi.groups.members(conversation.memberCount)} onClose={onClose}>
        <div className="flex flex-col gap-3">
          {isOwner && !adding ? (
            <div>
              <Button
                variant="secondary"
                onClick={() => {
                  setAdding(true);
                }}
              >
                <UserPlus size={20} aria-hidden="true" />
                {vi.groups.addMembers}
              </Button>
            </div>
          ) : null}
          {adding ? (
            <div className="flex flex-col gap-2 rounded-md border border-border p-3">
              <UserPicker
                selected={picked}
                onChange={setPicked}
                max={GROUP_ADD_BATCH_MAX}
                excludeIds={new Set(conversation.members.map((m) => m.userId))}
              />
              <FormError message={error} />
              <div className="flex justify-end gap-2">
                <Button
                  variant="secondary"
                  onClick={() => {
                    setAdding(false);
                    setPicked([]);
                    setError(null);
                  }}
                >
                  {vi.common.cancel}
                </Button>
                <Button
                  loading={add.isPending}
                  disabled={picked.length === 0}
                  onClick={() => {
                    setError(null);
                    add.mutate();
                  }}
                >
                  {vi.groups.addMembers}
                </Button>
              </div>
            </div>
          ) : null}
          <ul role="list" aria-label={vi.groups.members(conversation.memberCount)} className="max-h-96 overflow-y-auto">
            {conversation.members.map((m) => (
              <MemberRow key={m.userId} member={m} meId={meId} isOwner={isOwner} onRemove={setRemoving} />
            ))}
          </ul>
        </div>
      </Modal>
      <ConfirmDialog
        open={removing !== null}
        title={removing ? vi.groups.confirmRemove(removing.user.displayName) : ''}
        confirmLabel={vi.groups.remove}
        loading={remove.isPending}
        onConfirm={() => {
          if (removing) remove.mutate(removing);
        }}
        onCancel={() => {
          setRemoving(null);
        }}
      />
    </>
  );
}
