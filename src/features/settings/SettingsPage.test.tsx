import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { vi as t } from '../../i18n/vi';
import { readRefreshToken, writeRefreshToken } from '../../lib/api/token-storage';
import { useAuthStore } from '../../stores/auth.store';
import { useUiStore } from '../../stores/ui.store';
import { calledPath, okResponse, rawUser, requestBody, urlOf, userMe } from '../../test/fixtures';
import { currentPath, renderPage } from '../../test/render';
import { SettingsPage } from './SettingsPage';

describe('SettingsPage', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let logoutReply: () => Promise<Response>;
  const logoutCall = () => fetchMock.mock.calls.findIndex(([u]) => urlOf(u).endsWith('/auth/logout'));

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    useAuthStore.setState({ accessToken: 'tok', user: userMe(), bootstrapped: true, sessionEnded: null });
    writeRefreshToken('refresh-9');
    useUiStore.setState({ toasts: [] });
    logoutReply = () => Promise.resolve(okResponse(undefined));
    fetchMock.mockImplementation((input) =>
      urlOf(input).endsWith('/auth/logout') ? logoutReply() : Promise.resolve(okResponse(rawUser())),
    );
  });
  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('SettingsNav (role=navigation) có Hồ sơ, Giao diện, Đăng xuất; mục đang mở có aria-current', () => {
    renderPage(<SettingsPage />, { path: '/settings/:section', at: '/settings/theme' });
    const nav = screen.getByRole('navigation', { name: t.settings.title });
    expect(nav).toHaveTextContent(t.settings.sections.profile);
    expect(screen.getByRole('link', { name: t.settings.sections.theme })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: t.settings.logout })).toBeInTheDocument();
  });

  it('section không tồn tại → chuyển về /settings/profile', async () => {
    renderPage(<SettingsPage />, { path: '/settings/:section', at: '/settings/unknown-section' });
    expect(await screen.findByRole('heading', { name: t.settings.sections.profile, level: 2 })).toBeInTheDocument();
  });

  it('đăng xuất → POST /auth/logout { refreshToken }, xóa phiên + refresh token, về /login', async () => {
    renderPage(<SettingsPage />, { path: '/settings/:section', at: '/settings/profile' });
    fireEvent.click(screen.getByRole('button', { name: t.settings.logout }));
    await waitFor(() => {
      expect(currentPath()).toBe('/login');
    });
    expect(calledPath(fetchMock, logoutCall())).toBe('/auth/logout');
    expect(requestBody(fetchMock, logoutCall())).toEqual({ refreshToken: 'refresh-9' });
    expect(useAuthStore.getState().accessToken).toBeNull();
    expect(useAuthStore.getState().sessionEnded).toBeNull();
    expect(readRefreshToken()).toBeNull();
  });

  it('đăng xuất lỗi mạng → toast lỗi, giữ phiên (refresh token chưa bị thu hồi)', async () => {
    logoutReply = () => Promise.reject(new TypeError('Failed to fetch'));
    renderPage(<SettingsPage />, { path: '/settings/:section', at: '/settings/profile' });
    fireEvent.click(screen.getByRole('button', { name: t.settings.logout }));
    await waitFor(() => {
      expect(useUiStore.getState().toasts[0]).toMatchObject({ tone: 'error', text: t.auth.offline });
    });
    expect(useAuthStore.getState().accessToken).toBe('tok');
  });
});
