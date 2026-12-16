// client/src/features/friends/FriendsPanel.tsx — tab "Bạn bè" của cột trái: lời mời kết bạn đến (Chấp nhận / Từ chối)
// và danh sách bạn bè (chạm → mở/tạo hội thoại DIRECT; chấm online theo presence).
import { Button } from '../../components/ui/Button';
import { Avatar } from '../../components/ui/Avatar';
import { Spinner } from '../../components/ui/Spinner';
import { vi } from '../../i18n/vi';
import { OnlineDot } from '../presence/OnlineDot';
import { useStartDirect } from '../conversations/useStartDirect';
import { useFriendActions, useFriendRequests, useFriends } from './friends.api';
import type { Friendship, UserPublic } from '../../lib/api/contract';

/** Bỏ bản ghi không có thông tin người còn lại (user đã bị xóa). */
const withOther = (items: Friendship[]) =>
  items.filter((f): f is Friendship & { other: UserPublic } => f.other !== null);

export function FriendsPanel() {
  const friends = useFriends();
  const requests = useFriendRequests();
  const actions = useFriendActions();
  const start = useStartDirect();

  if (friends.isPending || requests.isPending) {
    return (
      <div className="flex justify-center p-6">
        <Spinner label={vi.app.loading} />
      </div>
    );
  }
  if (friends.isError || requests.isError) {
    return (
      <div className="flex flex-col items-center gap-3 p-6 text-center">
        <p className="text-sm text-text-secondary">{vi.friends.loadError}</p>
        <Button
          variant="secondary"
          onClick={() => {
            void friends.refetch();
            void requests.refetch();
          }}
        >
          {vi.common.retry}
        </Button>
      </div>
    );
  }
  const incoming = withOther(requests.data);
  const list = withOther(friends.data);
  return (
    <div>
      {incoming.length > 0 ? (
        <section aria-label={vi.friends.requests}>
          <h2 className="px-4 pt-2 text-xs font-semibold uppercase text-text-secondary">
            {vi.friends.requests} ({incoming.length})
          </h2>
          <ul role="list">
            {incoming.map((f) => {
              const u = f.other;
              return (
                <li key={f.id} className="flex items-center gap-3 px-4 py-2">
                  <Avatar name={u.displayName} src={u.avatarUrl} size={40} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span dir="auto" className="truncate text-base text-text">
                      {u.displayName}
                    </span>
                    <span className="truncate text-sm text-text-secondary">@{u.username}</span>
                  </span>
                  <Button
                    loading={actions.accept.isPending && actions.accept.variables === f.id}
                    aria-label={vi.friends.acceptFrom(u.displayName)}
                    onClick={() => {
                      actions.accept.mutate(f.id);
                    }}
                  >
                    {vi.friends.accept}
                  </Button>
                  <Button
                    variant="secondary"
                    loading={actions.reject.isPending && actions.reject.variables === f.id}
                    aria-label={vi.friends.rejectFrom(u.displayName)}
                    onClick={() => {
                      actions.reject.mutate(f.id);
                    }}
                  >
                    {vi.friends.reject}
                  </Button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
      <section aria-label={vi.friends.list}>
        <h2 className="px-4 pt-2 text-xs font-semibold uppercase text-text-secondary">
          {vi.friends.list} ({list.length})
        </h2>
        {list.length === 0 ? (
          <p className="p-4 text-center text-sm text-text-secondary">{vi.friends.empty}</p>
        ) : (
          <ul role="list">
            {list.map((f) => {
              const u = f.other;
              return (
                <li key={f.id}>
                  <button
                    type="button"
                    disabled={start.isPending}
                    aria-label={vi.conversations.messageTo(u.displayName)}
                    onClick={() => {
                      start.mutate(u.id);
                    }}
                    className="flex min-h-[56px] w-full items-center gap-3 px-4 py-2 text-left hover:bg-surface-3"
                  >
                    <span className="relative shrink-0">
                      <Avatar name={u.displayName} src={u.avatarUrl} size={40} />
                      <OnlineDot userId={u.id} />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span dir="auto" className="truncate text-base text-text">
                        {u.displayName}
                      </span>
                      <span className="truncate text-sm text-text-secondary">@{u.username}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
