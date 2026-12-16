// client/src/features/groups/MemberRow.tsx — một thành viên: avatar, tên ("(Bạn)"), nhãn vai trò; trưởng nhóm có menu
// "Xóa khỏi nhóm" cho thành viên khác (server chỉ cho OWNER xóa, OWNER không tự xóa mình).
import { Avatar } from '../../components/ui/Avatar';
import { Menu } from '../../components/ui/Menu';
import { vi } from '../../i18n/vi';
import type { Member } from '../../lib/api/contract';
import { OnlineDot } from '../presence/OnlineDot';

export function canRemove(isOwner: boolean, target: Member, meId: string): boolean {
  return isOwner && target.userId !== meId;
}

export function MemberRow({
  member,
  meId,
  isOwner,
  onRemove,
}: {
  member: Member;
  meId: string;
  isOwner: boolean;
  onRemove: (member: Member) => void;
}) {
  return (
    <li className="flex min-h-[56px] items-center gap-3">
      <span className="relative shrink-0">
        <Avatar name={member.user.displayName} src={member.user.avatarUrl} size={40} />
        <OnlineDot userId={member.userId} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span dir="auto" className="truncate text-base text-text">
          {member.user.displayName}
          {member.userId === meId ? ` ${vi.groups.you}` : ''}
        </span>
        <span className="text-sm text-text-secondary">
          @{member.user.username} · {vi.groups.roles[member.role]}
        </span>
      </span>
      {canRemove(isOwner, member, meId) ? (
        <Menu
          label={vi.groups.memberActions(member.user.displayName)}
          items={[
            {
              label: vi.groups.removeMember,
              danger: true,
              onSelect: () => {
                onRemove(member);
              },
            },
          ]}
        />
      ) : null}
    </li>
  );
}
