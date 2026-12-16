// client/src/features/groups/CreateGroupDialog.tsx — tạo nhóm: POST /conversations/group { name, memberIds }.
// Server yêu cầu tên 1–100 ký tự (sau trim) và 2–49 người khác ngoài mình (NOT_ENOUGH_MEMBERS / INVALID_MEMBERS);
// người tạo là trưởng nhóm (OWNER).
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { TextField } from '../../components/ui/TextField';
import { vi } from '../../i18n/vi';
import {
  GROUP_MAX_OTHER_MEMBERS,
  GROUP_MIN_OTHER_MEMBERS,
  GROUP_TITLE_MAX,
  countCodePoints,
  type UserPublic,
} from '../../lib/api/contract';
import { FormError } from '../auth/FormError';
import { formErrorMessage } from '../auth/form';
import { syncConversation } from '../conversations/cache';
import { conversationsApi } from '../conversations/conversations.api';
import { UserPicker } from './UserPicker';

export function groupTitleValid(title: string): boolean {
  const n = title.trim().length;
  return n >= 1 && n <= GROUP_TITLE_MAX;
}

export function CreateGroupDialog({ onClose }: { onClose: () => void }) {
  const [title, setTitle] = useState('');
  const [members, setMembers] = useState<UserPublic[]>([]);
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const titleOk = groupTitleValid(title);
  const enough = members.length >= GROUP_MIN_OTHER_MEMBERS;
  const create = useMutation({
    mutationFn: () =>
      conversationsApi.createGroup(
        title.trim(),
        members.map((m) => m.id),
      ),
    onSuccess: async (conversation) => {
      await syncConversation(queryClient, conversation);
      onClose();
      void navigate(`/chats/${conversation.id}`);
    },
    onError: (err) => {
      setError(formErrorMessage(err));
    },
  });
  return (
    <Modal
      open
      title={vi.groups.create}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {vi.common.cancel}
          </Button>
          <Button
            loading={create.isPending}
            disabled={!titleOk || !enough}
            onClick={() => {
              setError(null);
              create.mutate();
            }}
          >
            {vi.groups.create}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <TextField
          label={vi.groups.title}
          value={title}
          maxLength={GROUP_TITLE_MAX + 20}
          hint={vi.groups.titleCounter(countCodePoints(title.trim()))}
          onChange={(e) => {
            setTitle(e.target.value);
          }}
        />
        <UserPicker selected={members} onChange={setMembers} max={GROUP_MAX_OTHER_MEMBERS} />
        {!enough ? <p className="text-sm text-text-secondary">{vi.groups.minMembers}</p> : null}
        <FormError message={error} />
      </div>
    </Modal>
  );
}
