// client/src/features/settings/SettingsNav.tsx — menu cài đặt 5 mục kèm icon, role="navigation".
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Ban, Bell, ChevronRight, LogOut, Palette, Shield, User } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { vi } from '../../i18n/vi';
import { ApiError } from '../../lib/api/http';
import { useAuthStore } from '../../stores/auth.store';
import { useUiStore } from '../../stores/ui.store';
import { authApi } from '../auth/auth.api';
import { formErrorMessage } from '../auth/form';

export const SETTINGS_SECTIONS = ['profile', 'security', 'notifications', 'blocked', 'theme'] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

const SECTION_ICONS: Record<SettingsSection, ReactNode> = {
  profile: <User size={18} aria-hidden="true" />,
  security: <Shield size={18} aria-hidden="true" />,
  notifications: <Bell size={18} aria-hidden="true" />,
  blocked: <Ban size={18} aria-hidden="true" />,
  theme: <Palette size={18} aria-hidden="true" />,
};

export function SettingsNav() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const pushToast = useUiStore((s) => s.pushToast);

  const finish = () => {
    useAuthStore.getState().signOut();
    queryClient.clear();
    void navigate('/login', { replace: true });
  };

  const logout = useMutation({
    mutationFn: authApi.logout,
    onSuccess: finish,
    onError: (err) => {
      // 4xx: phiên đã hết ở server → coi như đã đăng xuất.
      if (err instanceof ApiError && err.status < 500) finish();
      else pushToast('error', formErrorMessage(err));
    },
  });

  return (
    <nav aria-label={vi.settings.title} className="flex flex-col gap-1 p-4">
      <div className="mb-3 flex items-center gap-2">
        <Link
          to="/chats"
          aria-label={vi.common.back}
          title={vi.common.back}
          className="inline-flex h-10 w-10 items-center justify-center rounded-pill text-text hover:bg-surface-3"
        >
          <ArrowLeft size={20} aria-hidden="true" />
        </Link>
        <h1 className="text-2xl font-semibold">{vi.settings.title}</h1>
      </div>
      <ul className="flex flex-col gap-1">
        {SETTINGS_SECTIONS.map((section) => (
          <li key={section}>
            <NavLink
              to={`/settings/${section}`}
              className={({ isActive }) =>
                `flex min-h-[44px] items-center justify-between rounded-xl px-3 text-base transition-colors ${
                  isActive ? 'bg-primary/12 font-medium text-primary' : 'text-text hover:bg-surface-3'
                }`
              }
            >
              <span className="flex items-center gap-3">
                {SECTION_ICONS[section]}
                <span>{vi.settings.sections[section]}</span>
              </span>
              <ChevronRight size={20} aria-hidden="true" className="text-text-secondary md:hidden" />
            </NavLink>
          </li>
        ))}
      </ul>
      <div className="mt-5 border-t border-border pt-4">
        <Button
          variant="secondary"
          fullWidth
          loading={logout.isPending}
          onClick={() => {
            logout.mutate();
          }}
        >
          <LogOut size={18} aria-hidden="true" />
          {vi.settings.logout}
        </Button>
      </div>
    </nav>
  );
}
