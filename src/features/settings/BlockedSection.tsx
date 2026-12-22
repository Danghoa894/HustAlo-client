// client/src/features/settings/BlockedSection.tsx — danh sách người dùng đã chặn (GET /friendships/blocked) và nút Bỏ chặn.
import { Ban } from 'lucide-react';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { vi } from '../../i18n/vi';
import { useBlockedUsers, useFriendActions } from '../friends/friends.api';
import { SectionSkeleton } from './SectionSkeleton';

export function BlockedSection() {
  const blocked = useBlockedUsers();
  const { unblock } = useFriendActions();
  const items = blocked.data ?? [];

  return (
    <section aria-labelledby="settings-blocked-heading" className="flex max-w-xl flex-col gap-5">
      <div>
        <h2 id="settings-blocked-heading" className="mb-1 text-xl font-semibold">
          {vi.settings.blocked.title}
        </h2>
        <p className="text-sm text-text-secondary">{vi.settings.blocked.hint}</p>
      </div>

      {blocked.isPending ? (
        <SectionSkeleton />
      ) : blocked.isError ? (
        <div role="alert" className="rounded-xl border border-border bg-surface-2/60 p-4 text-sm text-text-secondary">
          {vi.settings.blocked.loadError}
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-border bg-surface-2/60 px-6 py-10 text-center text-sm text-text-secondary">
          <Ban size={28} aria-hidden="true" className="opacity-50" />
          <p>{vi.settings.blocked.empty}</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-2 rounded-xl border border-border bg-surface-2/60 p-3">
          {items.map((f) => {
            const target = f.other;
            if (!target) return null;
            return (
              <li
                key={f.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface px-3 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={target.displayName} src={target.avatarUrl} size={40} />
                  <div className="min-w-0">
                    <p dir="auto" className="truncate text-sm font-medium text-text">
                      {target.displayName}
                    </p>
                    <p className="truncate text-xs text-text-secondary">@{target.username}</p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  loading={unblock.isPending && unblock.variables === target.id}
                  onClick={() => {
                    unblock.mutate(target.id);
                  }}
                >
                  {vi.settings.blocked.unblock}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
