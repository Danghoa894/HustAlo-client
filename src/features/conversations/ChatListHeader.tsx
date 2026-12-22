// client/src/features/conversations/ChatListHeader.tsx — avatar → /settings/profile, "Trò chuyện mới", "Cài đặt" (ui_ux_spec.md §3.2)
import { Settings, SquarePen } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Avatar } from '../../components/ui/Avatar';
import { IconButton } from '../../components/ui/IconButton';
import { vi } from '../../i18n/vi';
import { useAuthStore } from '../../stores/auth.store';

export function ChatListHeader({ onNewChat }: { onNewChat: () => void }) {
  const user = useAuthStore((s) => s.user);
  const navigate = useNavigate();
  return (
    <header className="flex items-center gap-2.5 border-b border-border/60 px-4 pb-3 pt-[max(12px,var(--safe-top))]">
      <Link
        to="/settings/profile"
        className="hidden shrink-0 rounded-pill ring-2 ring-primary/20 transition hover:ring-primary/50 md:inline-flex"
      >
        <Avatar name={user?.displayName ?? ''} src={user?.avatarUrl ?? null} size={40} />
        <span className="sr-only">{vi.settings.sections.profile}</span>
      </Link>
      <h1 className="flex-1 bg-gradient-to-r from-primary to-indigo-500 bg-clip-text text-lg font-extrabold tracking-tight text-transparent">
        {vi.app.name}
      </h1>
      <IconButton
        label={vi.conversations.newChat}
        icon={<SquarePen size={20} aria-hidden="true" />}
        onClick={onNewChat}
      />
      <IconButton
        label={vi.conversations.settings}
        icon={<Settings size={20} aria-hidden="true" />}
        onClick={() => {
          void navigate('/settings');
        }}
      />
    </header>
  );
}
