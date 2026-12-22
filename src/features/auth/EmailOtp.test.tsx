import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { errorMessage } from '../../i18n/errors';
import { vi as t } from '../../i18n/vi';
import { useAuthStore } from '../../stores/auth.store';
import { calledPath, errorResponse, fakeJwt, okResponse, rawAuth, requestBody } from '../../test/fixtures';
import { currentPath, renderPage } from '../../test/render';
import { RegisterPage } from './RegisterPage';

const change = (label: string, value: string) => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
};

describe('RegisterPage — Xác thực Gmail OTP', () => {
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

  it('bấm Gửi mã xác thực Gmail → POST /auth/send-otp, nhập 6 số và gửi kèm otp khi đăng ký', async () => {
    fetchMock
      .mockResolvedValueOnce(okResponse({ sent: true, delivered: true, expiresInSec: 300 }))
      .mockResolvedValueOnce(okResponse(rawAuth(fakeJwt()), 201));

    renderPage(<RegisterPage />, { path: '/register' });
    change(t.auth.email, 'alice@gmail.com');
    fireEvent.click(screen.getByRole('button', { name: t.auth.sendOtp }));

    expect(await screen.findByText(t.auth.otpSent)).toBeInTheDocument();
    expect(calledPath(fetchMock, 0)).toBe('/auth/send-otp');

    change(t.auth.otpLabel, '12a34b56');
    expect(screen.getByLabelText(t.auth.otpLabel)).toHaveValue('123456');

    change(t.auth.username, 'alice_otp');
    change(t.auth.displayName, 'Alice OTP');
    change(t.auth.password, 'Secret123');
    change(t.auth.confirmPassword, 'Secret123');
    fireEvent.click(screen.getByRole('button', { name: t.auth.submitRegister }));

    await waitFor(() => {
      expect(currentPath()).toBe('/chats');
    });
    expect(calledPath(fetchMock, 1)).toBe('/auth/register');
    expect(requestBody(fetchMock, 1)).toMatchObject({
      email: 'alice@gmail.com',
      otp: '123456',
    });
  });

  it('server trả 400 OTP_INVALID → hiện ô nhập OTP cùng thông báo lỗi', async () => {
    fetchMock.mockResolvedValueOnce(errorResponse(400, 'OTP_INVALID'));
    renderPage(<RegisterPage />, { path: '/register' });
    change(t.auth.email, 'bob@gmail.com');
    change(t.auth.username, 'bob_otp');
    change(t.auth.displayName, 'Bob OTP');
    change(t.auth.password, 'Secret123');
    change(t.auth.confirmPassword, 'Secret123');
    fireEvent.click(screen.getByRole('button', { name: t.auth.submitRegister }));

    expect(await screen.findByText(errorMessage('OTP_INVALID'))).toBeInTheDocument();
    expect(screen.getByLabelText(t.auth.otpLabel)).toBeInTheDocument();
  });
});
