// client/src/features/conversations/ConversationList.tsx — Q['conversations']: GET /conversations (server trả toàn bộ,
// sắp theo hoạt động mới nhất) ghép chi tiết từng hội thoại; ↑/↓ chuyển mục; skeleton / trống / lỗi.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { KeyboardEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { vi } from '../../i18n/vi';
import { useAuthStore } from '../../stores/auth.store';
import { conversationKeys, listSummaries } from './conversations.api';
import { ConversationListItem } from './ConversationListItem';

export function useConversationList() {
  const queryClient = useQueryClient();
  const meId = useAuthStore((s) => s.user?.id ?? '');
  return useQuery({
    queryKey: conversationKeys.list,
    queryFn: () => listSummaries(queryClient, meId),
    enabled: meId !== '',
  });
}

function Skeleton() {
  return (
    <div role="status" aria-label={vi.app.loading}>
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} aria-hidden="true" className="flex items-center gap-3 px-4 py-2">
          <span className="h-12 w-12 animate-pulse rounded-pill bg-surface-3" />
          <span className="flex flex-1 flex-col gap-2">
            <span className="h-3 w-1/2 animate-pulse rounded-sm bg-surface-3" />
            <span className="h-3 w-3/4 animate-pulse rounded-sm bg-surface-3" />
          </span>
        </div>
      ))}
    </div>
  );
}

export function ConversationList({ onStartChat }: { onStartChat: () => void }) {
  const meId = useAuthStore((s) => s.user?.id ?? '');
  const q = useConversationList();

  if (q.isPending) return <Skeleton />;
  if (q.isError) {
    return (
      <div className="flex flex-col items-center gap-3 p-6 text-center">
        <p className="text-sm text-text-secondary">{vi.conversations.loadError}</p>
        <Button variant="secondary" onClick={() => void q.refetch()}>
          {vi.common.retry}
        </Button>
      </div>
    );
  }
  const items = q.data;
  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 p-6 text-center">
        <p className="text-sm text-text-secondary">{vi.conversations.empty}</p>
        <Button onClick={onStartChat}>{vi.conversations.startChat}</Button>
      </div>
    );
  }

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const links = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[data-conversation-link]'));
    const i = links.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    e.preventDefault();
    links[e.key === 'ArrowDown' ? Math.min(i + 1, links.length - 1) : Math.max(i - 1, 0)]?.focus();
  };

  return (
    <ul role="list" aria-label={vi.conversations.sectionConversations} onKeyDown={onKeyDown}>
      {items.map((c) => (
        <ConversationListItem key={c.id} c={c} meId={meId} />
      ))}
    </ul>
  );
}
