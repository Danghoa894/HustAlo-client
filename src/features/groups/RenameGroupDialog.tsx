// client/src/features/groups/RenameGroupDialog.tsx — "Đổi tên nhóm": PATCH /conversations/:id { name } (chỉ trưởng nhóm
// — OWNER_REQUIRED). Server trả document hội thoại không kèm thành viên → tải lại chi tiết + danh sách.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { TextField } from '../../components/ui/TextField';
import { vi } from '../../i18n/vi';
import { GROUP_TITLE_MAX, countCodePoints, type Conversation } from '../../lib/api/contract';
import { formErrorMessage } from '../auth/form';
import { conversationKeys, conversationsApi } from '../conversations/conversations.api';
import { groupTitleValid } from './CreateGroupDialog';

export function RenameGroupDialog({ conversation, onClose }: { conversation: Conversation; onClose: () => void }) {
  const [title, setTitle] = useState(conversation.title ?? '');
  const [error, setError] = useState<string | undefined>();
  const queryClient = useQueryClient();
  const valid = groupTitleValid(title);
  const rename = useMutation({
    mutationFn: () => conversationsApi.rename(conversation.id, title.trim()),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: conversationKeys.one(conversation.id) });
      await queryClient.invalidateQueries({ queryKey: conversationKeys.list, exact: true });
      onClose();
    },
    onError: (err) => {
      setError(formErrorMessage(err));
    },
  });
  return (
    <Modal
      open
      title={vi.groups.rename}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {vi.common.cancel}
          </Button>
          <Button
            loading={rename.isPending}
            disabled={!valid}
            onClick={() => {
              rename.mutate();
            }}
          >
            {vi.common.save}
          </Button>
        </>
      }
    >
      <TextField
        label={vi.groups.title}
        value={title}
        error={error ?? (valid || title === '' ? undefined : vi.groups.titleInvalid(GROUP_TITLE_MAX))}
        hint={vi.groups.titleCounter(countCodePoints(title.trim()))}
        onChange={(e) => {
          setTitle(e.target.value);
          setError(undefined);
        }}
      />
    </Modal>
  );
}
