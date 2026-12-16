import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { errorMessage } from '../../i18n/errors';
import { vi as t } from '../../i18n/vi';
import { useAuthStore } from '../../stores/auth.store';
import { readRefreshToken } from '../../lib/api/token-storage';
import { calledPath, errorResponse, fakeJwt, okResponse, rawAuth, requestBody } from '../../test/fixtures';
import { currentPath, renderPage } from '../../test/render';
import { LoginPage } from './LoginPage';

function fill(email: string, password: string) {
  fireEvent.change(screen.getByLabelText(t.auth.email), { target: { value: email } });
  fireEvent.change(screen.getByLabelText(t.auth.password), { target: { value: password } });
}
const submit = () => {
  fireEvent.click(screen.getByRole('button', { name: t.auth.submitLogin }));
};

describe('LoginPage', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    useAuthStore.setState({ accessToken: null, expiresAt: null, user: null, bootstrapped: true, sessionEnded: null });
  });
  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    localStorage.clear();
  });

  it('đăng nhập thành công → POST /auth/login {email đã trim, password}, lưu phiên + refresh token, tới next hợp lệ', async () => {
    const token = fakeJwt();
    fetchMock.mockResolvedValueOnce(okResponse(rawAuth(token)));
    renderPage(<LoginPage />, { path: '/login', at: '/login?next=%2Fsettings%2Fprofile' });
    fill('  alice@hustalo.local ', 'Secret123');
    submit();
    await waitFor(() => {
      expect(currentPath()).toBe('/settings/profile');
    });
    expect(calledPath(fetchMock, 0)).toBe('/auth/login');
    expect(requestBody(fetchMock, 0)).toEqual({ email: 'alice@hustalo.local', password: 'Secret123' });
    expect(useAuthStore.getState().accessToken).toBe(token);
    expect(useAuthStore.getState().user?.id).toBe('6720a1b2c3d4e5f601234561');
    expect(readRefreshToken()).toBe('refresh-1');
  });

  it('next độc hại bị bỏ qua → /chats', async () => {
    fetchMock.mockResolvedValueOnce(okResponse(rawAuth()));
    renderPage(<LoginPage />, { path: '/login', at: '/login?next=%2F%2Fevil.example' });
    fill('alice@hustalo.local', 'Secret123');
    submit();
    await waitFor(() => {
      expect(currentPath()).toBe('/chats');
    });
  });

  it('TC-AC-003 401 INVALID_CREDENTIALS → FormError "Email hoặc mật khẩu không đúng" (role=alert)', async () => {
    fetchMock.mockResolvedValueOnce(errorResponse(401, 'INVALID_CREDENTIALS'));
    renderPage(<LoginPage />, { path: '/login' });
    fill('alice@hustalo.local', 'wrong-pass1');
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent(t.auth.invalidCredentials);
    expect(useAuthStore.getState().accessToken).toBeNull();
  });

  it('TC-SEC-005 429 → đếm ngược theo Retry-After, nút đăng nhập disabled tới hết', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fetchMock.mockResolvedValueOnce(errorResponse(429, 'RATE_LIMITED', { headers: { 'Retry-After': '3' } }));
    renderPage(<LoginPage />, { path: '/login' });
    fill('alice@hustalo.local', 'wrong-pass1');
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent(t.auth.rateLimited(3));
    const button = screen.getByRole('button', { name: t.auth.submitLogin });
    expect(button).toBeDisabled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(screen.getByRole('alert')).toHaveTextContent(t.auth.rateLimited(2));
    for (const _ of [1, 2]) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
    }
    expect(screen.queryByRole('alert')).toBeNull();
    expect(button).toBeEnabled();
  });

  it('500 → thông báo lỗi chung; lỗi mạng → "Không có kết nối mạng"', async () => {
    fetchMock.mockResolvedValueOnce(errorResponse(500, 'INTERNAL_SERVER_ERROR'));
    renderPage(<LoginPage />, { path: '/login' });
    fill('alice@hustalo.local', 'Secret123');
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent(errorMessage('INTERNAL_SERVER_ERROR'));
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    submit();
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(t.auth.offline);
    });
  });

  it('validate client theo luật Zod của server: submit trống → lỗi dưới trường, focus trường lỗi đầu, không gọi API', () => {
    renderPage(<LoginPage />, { path: '/login' });
    submit();
    expect(fetchMock).not.toHaveBeenCalled();
    const email = screen.getByLabelText(t.auth.email);
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(email).toHaveFocus();
    expect(screen.getAllByText(t.common.required)).toHaveLength(2);
  });

  it('email sai định dạng: lỗi hiện khi blur', () => {
    renderPage(<LoginPage />, { path: '/login' });
    const email = screen.getByLabelText(t.auth.email);
    fireEvent.change(email, { target: { value: 'not-an-email' } });
    expect(screen.queryByText(t.auth.invalidEmail)).toBeNull();
    fireEvent.blur(email);
    expect(screen.getByText(t.auth.invalidEmail)).toBeInTheDocument();
  });

  it('đang gửi: nút "Đang đăng nhập…" và form aria-busy', async () => {
    let resolve: (r: Response) => void = () => undefined;
    fetchMock.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    renderPage(<LoginPage />, { path: '/login' });
    fill('alice@hustalo.local', 'Secret123');
    submit();
    expect(await screen.findByRole('button', { name: t.auth.submittingLogin })).toBeDisabled();
    expect(screen.getByRole('form')).toHaveAttribute('aria-busy', 'true');
    resolve(okResponse(rawAuth()));
    await waitFor(() => {
      expect(currentPath()).toBe('/chats');
    });
  });

  it('nút hiện/ẩn mật khẩu có aria-label', () => {
    renderPage(<LoginPage />, { path: '/login' });
    const pw = screen.getByLabelText(t.auth.password);
    expect(pw).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: t.common.showPassword }));
    expect(pw).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: t.common.hidePassword })).toBeInTheDocument();
  });
});
