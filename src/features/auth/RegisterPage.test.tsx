import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { vi as t } from '../../i18n/vi';
import { useAuthStore } from '../../stores/auth.store';
import { DISPLAY_NAME_MAX } from '../../lib/api/contract';
import { calledPath, errorResponse, fakeJwt, okResponse, rawAuth, requestBody } from '../../test/fixtures';
import { currentPath, renderPage } from '../../test/render';
import { RegisterPage } from './RegisterPage';

const change = (label: string, value: string) => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
};

function fillValid() {
  change(t.auth.email, 'dave@example.com');
  change(t.auth.username, 'dave');
  change(t.auth.displayName, 'Dave Phạm');
  change(t.auth.password, 'Secret123');
  change(t.auth.confirmPassword, 'Secret123');
}
const submit = () => {
  fireEvent.click(screen.getByRole('button', { name: t.auth.submitRegister }));
};

describe('RegisterPage', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    useAuthStore.setState({ accessToken: null, expiresAt: null, user: null, bootstrapped: true, sessionEnded: null });
  });
  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('đăng ký thành công → POST /auth/register (không gửi confirm), lưu phiên, về /chats', async () => {
    const token = fakeJwt();
    fetchMock.mockResolvedValueOnce(okResponse(rawAuth(token), 201));
    renderPage(<RegisterPage />, { path: '/register' });
    fillValid();
    submit();
    await waitFor(() => {
      expect(currentPath()).toBe('/chats');
    });
    expect(calledPath(fetchMock, 0)).toBe('/auth/register');
    const body = requestBody(fetchMock, 0) as Record<string, unknown>;
    expect(body).toEqual({
      email: 'dave@example.com',
      username: 'dave',
      displayName: 'Dave Phạm',
      password: 'Secret123',
    });
    expect(useAuthStore.getState().accessToken).toBe(token);
  });

  it('username tự chuyển chữ thường, có gợi ý định dạng', () => {
    renderPage(<RegisterPage />, { path: '/register' });
    change(t.auth.username, 'Dave_Pham');
    expect(screen.getByLabelText(t.auth.username)).toHaveValue('dave_pham');
    expect(screen.getByText(t.auth.usernameHint)).toBeInTheDocument();
    expect(screen.getByText(t.auth.passwordHint)).toBeInTheDocument();
  });

  it.each([
    ['email', 'EMAIL_ALREADY_EXISTS', t.auth.email, t.auth.emailTaken],
    ['username', 'USERNAME_ALREADY_EXISTS', t.auth.username, t.auth.usernameTaken],
    ['displayName', 'DISPLAY_NAME_ALREADY_EXISTS', t.auth.displayName, t.auth.displayNameTaken],
  ] as const)(
    'TC-AUTH-001 409 trùng %s (%s) → lỗi inline tại trường, focus trường đó',
    async (field, code, label, msg) => {
      fetchMock.mockResolvedValueOnce(errorResponse(409, code));
      renderPage(<RegisterPage />, { path: '/register' });
      fillValid();
      submit();
      expect(await screen.findByText(msg)).toBeInTheDocument();
      const input = screen.getByLabelText(label);
      expect(input).toHaveAttribute('aria-invalid', 'true');
      expect(input).toHaveFocus();
      // Sửa trường → lỗi server biến mất
      change(label, field === 'email' ? 'dave2@example.com' : 'dave2');
      expect(screen.queryByText(msg)).toBeNull();
    },
  );

  it('nhập lại mật khẩu không khớp → lỗi, không gọi API', () => {
    renderPage(<RegisterPage />, { path: '/register' });
    fillValid();
    change(t.auth.confirmPassword, 'Secret124');
    submit();
    expect(screen.getByText(t.auth.passwordMismatch)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('mật khẩu ngắn hơn 8 ký tự → "Mật khẩu cần 8–64 ký tự"', () => {
    renderPage(<RegisterPage />, { path: '/register' });
    fillValid();
    change(t.auth.password, 'abc1234');
    change(t.auth.confirmPassword, 'abc1234');
    submit();
    expect(screen.getByText(t.auth.invalidPassword)).toBeInTheDocument();
  });

  it('displayName: bộ đếm chỉ hiện khi còn ≤ 20 ký tự', () => {
    renderPage(<RegisterPage />, { path: '/register' });
    const near = DISPLAY_NAME_MAX - 20;
    change(t.auth.displayName, 'a'.repeat(near - 1));
    expect(screen.queryByText(`${near - 1}/${DISPLAY_NAME_MAX}`)).toBeNull();
    change(t.auth.displayName, 'a'.repeat(near));
    expect(screen.getByText(`${near}/${DISPLAY_NAME_MAX}`)).toBeInTheDocument();
  });

  it('400 VALIDATION_ERROR với details Zod (path mảng) → lỗi gắn vào trường', async () => {
    fetchMock.mockResolvedValueOnce(
      errorResponse(400, 'VALIDATION_ERROR', { details: [{ path: ['username'], message: 'Invalid' }] }),
    );
    renderPage(<RegisterPage />, { path: '/register' });
    fillValid();
    submit();
    await waitFor(() => {
      expect(screen.getByLabelText(t.auth.username)).toHaveAttribute('aria-invalid', 'true');
    });
  });

  it('TC-SEC-005 429 → "Bạn đã thử quá nhiều lần…" theo Retry-After, nút disabled', async () => {
    fetchMock.mockResolvedValueOnce(errorResponse(429, 'RATE_LIMITED', { headers: { 'Retry-After': '30' } }));
    renderPage(<RegisterPage />, { path: '/register' });
    fillValid();
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent(t.auth.rateLimited(30));
    expect(screen.getByRole('button', { name: t.auth.submitRegister })).toBeDisabled();
  });
});
