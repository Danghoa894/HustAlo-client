import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { vi as t } from '../../i18n/vi';
import { NOTIFICATION_STORAGE_KEY } from '../../lib/sound/notify-sound';
import { ACCENT_STORAGE_KEY, FONT_SIZE_STORAGE_KEY } from '../../lib/theme/theme';
import { useAuthStore } from '../../stores/auth.store';
import { useUiStore } from '../../stores/ui.store';
import { BOB_ID, ME_ID, errorResponse, okResponse, rawUser, requestBody, urlOf, userMe } from '../../test/fixtures';
import { renderPage } from '../../test/render';
import { BlockedSection } from './BlockedSection';
import { NotificationsSection } from './NotificationsSection';
import { SecuritySection } from './SecuritySection';
import { ThemeSection } from './ThemeSection';

describe('Settings suite (Bảo mật, Thông báo, Đã chặn, Màu chủ đạo)', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    useAuthStore.setState({ accessToken: 'tok', user: userMe(), bootstrapped: true });
    useUiStore.setState({ toasts: [] });
    localStorage.clear();
  });

  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('SecuritySection đổi mật khẩu thành công gọi POST /auth/change-password và hiện toast', async () => {
    fetchMock.mockResolvedValueOnce(okResponse({ changed: true }));
    renderPage(<SecuritySection />, { path: '/settings/security' });

    fireEvent.change(screen.getByLabelText(t.settings.security.currentPassword), { target: { value: 'OldPass123' } });
    fireEvent.change(screen.getByLabelText(t.settings.security.newPassword), { target: { value: 'NewPass456' } });
    fireEvent.change(screen.getByLabelText(t.settings.security.confirmNewPassword), {
      target: { value: 'NewPass456' },
    });
    fireEvent.click(screen.getByRole('button', { name: t.settings.security.submit }));

    await waitFor(() => {
      expect(useUiStore.getState().toasts[0]).toMatchObject({ tone: 'success', text: t.settings.security.changed });
    });
    expect(requestBody(fetchMock, 0)).toEqual({ currentPassword: 'OldPass123', newPassword: 'NewPass456' });
    // Form trở về trạng thái ban đầu: ô trống nhưng không báo lỗi "bắt buộc".
    for (const label of [
      t.settings.security.currentPassword,
      t.settings.security.newPassword,
      t.settings.security.confirmNewPassword,
    ]) {
      expect(screen.getByLabelText(label)).toHaveValue('');
    }
    expect(screen.queryByText(t.common.required)).toBeNull();
  });

  it('NotificationsSection lưu bật/tắt âm thanh vào localStorage', () => {
    renderPage(<NotificationsSection />, { path: '/settings/notifications' });
    const soundToggle = screen.getByLabelText(t.settings.notifications.soundLabel);
    expect(soundToggle).toBeChecked();

    fireEvent.click(soundToggle);
    expect(soundToggle).not.toBeChecked();
    expect(JSON.parse(localStorage.getItem(NOTIFICATION_STORAGE_KEY) ?? '{}')).toMatchObject({ soundEnabled: false });

    fireEvent.click(screen.getByRole('button', { name: t.settings.notifications.testSound }));
  });

  it('BlockedSection liệt kê người bị chặn và gọi DELETE /friendships/users/:id/block khi bấm Bỏ chặn', async () => {
    fetchMock.mockImplementation((input, init) => {
      const url = urlOf(input);
      if (url.endsWith('/friendships/blocked')) {
        return Promise.resolve(
          okResponse([
            {
              _id: 'f-block-1',
              requesterId: ME_ID,
              addresseeId: rawUser({ id: BOB_ID, username: 'bob', displayName: 'Bob Trần' }),
              status: 'BLOCKED',
              createdAt: '2026-01-01T00:00:00.000Z',
              updatedAt: '2026-01-01T00:00:00.000Z',
            },
          ]),
        );
      }
      if (url.endsWith(`/friendships/users/${BOB_ID}/block`) && init?.method === 'DELETE') {
        return Promise.resolve(okResponse({}));
      }
      return Promise.resolve(errorResponse(404, 'NOT_FOUND'));
    });

    renderPage(<BlockedSection />, { path: '/settings/blocked' });
    expect(await screen.findByText('Bob Trần')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: t.settings.blocked.unblock }));
    await waitFor(() => {
      expect(useUiStore.getState().toasts.at(-1)?.text).toBe(t.friends.unblocked);
    });
  });

  it('ThemeSection đổi Màu chủ đạo và Cỡ chữ tin nhắn, lưu localStorage và cập nhật DOM', () => {
    renderPage(<ThemeSection />, { path: '/settings/theme' });
    fireEvent.click(screen.getByRole('button', { name: t.settings.theme.accents.violet }));
    expect(localStorage.getItem(ACCENT_STORAGE_KEY)).toBe('violet');
    expect(document.documentElement.dataset.accent).toBe('violet');

    fireEvent.click(screen.getByRole('button', { name: t.settings.theme.fontSizes.lg }));
    expect(localStorage.getItem(FONT_SIZE_STORAGE_KEY)).toBe('lg');
    expect(document.documentElement.dataset.fontSize).toBe('lg');
  });
});
