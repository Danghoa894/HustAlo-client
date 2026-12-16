// client/src/features/friends/AddFriendButton.tsx — nút kết bạn theo quan hệ đã biết: đã là bạn → nhãn "Bạn bè";
// người đó đã mời mình → "Chấp nhận"; mình đã gửi trong phiên → "Hủy lời mời"; còn lại → "Kết bạn".
import type { UserPublic } from '../../lib/api/contract';
import { Button } from '../../components/ui/Button';
import { vi } from '../../i18n/vi';
import { useFriendActions, useFriendRequests, useFriends, useSentRequests } from './friends.api';

export function AddFriendButton({ user }: { user: UserPublic }) {
  const friends = useFriends();
  const requests = useFriendRequests();
  const sent = useSentRequests();
  const actions = useFriendActions();
  if (friends.data?.some((f) => f.other?.id === user.id)) {
    return <span className="self-center px-2 text-sm text-text-secondary">{vi.friends.isFriend}</span>;
  }
  const incoming = requests.data?.find((f) => f.requesterId === user.id);
  if (incoming) {
    return (
      <Button
        variant="secondary"
        loading={actions.accept.isPending && actions.accept.variables === incoming.id}
        aria-label={vi.friends.acceptFrom(user.displayName)}
        onClick={() => {
          actions.accept.mutate(incoming.id);
        }}
      >
        {vi.friends.accept}
      </Button>
    );
  }
  const sentId = sent[user.id];
  if (sentId) {
    return (
      <Button
        variant="secondary"
        loading={actions.cancel.isPending}
        aria-label={vi.friends.cancelTo(user.displayName)}
        onClick={() => {
          actions.cancel.mutate({ userId: user.id, requestId: sentId });
        }}
      >
        {vi.friends.cancel}
      </Button>
    );
  }
  return (
    <Button
      variant="secondary"
      loading={actions.send.isPending && actions.send.variables === user.id}
      aria-label={vi.friends.addTo(user.displayName)}
      onClick={() => {
        actions.send.mutate(user.id);
      }}
    >
      {vi.friends.add}
    </Button>
  );
}
