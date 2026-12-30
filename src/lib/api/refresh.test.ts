import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../../stores/auth.store';
import { calledPath, errorResponse, fakeJwt, okResponse, requestBody, userMe } from '../../test/fixtures';
import { setTokenRefresher } from './http';
import { bootstrapSession, installTokenRefresher, refreshAccessToken, resetRefreshStateForTest } from './refresh';
import { hasSession, markSession } from './token-storage';

describe('lib/api/refresh', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    localStorage.clear();
    useAuthStore.setState({ accessToken: null, expiresAt: null, user: null, bootstrapped: false, sessionEnded: null });
  });

  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
    resetRefreshStateForTest();
    localStorage.clear();
  });

  it('POST /auth/refresh kèm cookie, không có body → lưu access token mới, nạp /users/me', async () => {
    markSession(true);
    const access = fakeJwt();
    fetchMock
      .mockResolvedValueOnce(okResponse({ accessToken: access }))
      .mockResolvedValueOnce(okResponse({ ...userMe(), _id: userMe().id }));
    await expect(refreshAccessToken()).resolves.toBe(access);
    expect(calledPath(fetchMock, 0)).toBe('/auth/refresh');
    expect(requestBody(fetchMock, 0)).toBeUndefined();
    expect(fetchMock.mock.calls[0]?.[1]?.credentials).toBe('include');
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get('Authorization')).toBeNull();
    expect(calledPath(fetchMock, 1)).toBe('/users/me');
    expect(useAuthStore.getState().accessToken).toBe(access);
    expect(useAuthStore.getState().user?.username).toBe('alice');
    expect(hasSession()).toBe(true);
  });

  it('chưa đăng nhập (không có cờ phiên) → null, không gọi server', async () => {
    await expect(refreshAccessToken()).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('installTokenRefresher xóa refresh token mà bản cũ lưu trong localStorage', () => {
    // eslint-disable-next-line no-restricted-syntax -- dựng lại dữ liệu bản cũ để kiểm tra việc xóa
    localStorage.setItem('hustalo.refreshToken', 'cu');
    installTokenRefresher();
    expect(localStorage.getItem('hustalo.refreshToken')).toBeNull();
    setTokenRefresher(null);
  });

  it('nhiều lời gọi đồng thời trong một tab chỉ gửi một request', async () => {
    markSession(true);
    useAuthStore.setState({ user: userMe() });
    const access = fakeJwt();
    fetchMock.mockResolvedValueOnce(okResponse({ accessToken: access }));
    const all = await Promise.all([refreshAccessToken(), refreshAccessToken(), refreshAccessToken()]);
    expect(all).toEqual([access, access, access]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('chạy trong Web Lock "hustalo-refresh" khi trình duyệt hỗ trợ', async () => {
    markSession(true);
    useAuthStore.setState({ user: userMe() });
    const request = vi.fn((_name: string, cb: () => Promise<unknown>) => cb());
    Object.defineProperty(navigator, 'locks', { configurable: true, value: { request } });
    try {
      fetchMock.mockResolvedValueOnce(okResponse({ accessToken: fakeJwt() }));
      await refreshAccessToken();
      expect(request).toHaveBeenCalledWith('hustalo-refresh', expect.any(Function));
    } finally {
      Reflect.deleteProperty(navigator, 'locks');
    }
  });

  it('401 INVALID_REFRESH_TOKEN → null (phiên không còn hợp lệ)', async () => {
    markSession(true);
    fetchMock.mockResolvedValueOnce(errorResponse(401, 'INVALID_REFRESH_TOKEN'));
    await expect(refreshAccessToken()).resolves.toBeNull();
  });

  it('bootstrapSession: refresh một lần lúc khởi động rồi đánh dấu bootstrapped, kể cả khi 401', async () => {
    markSession(true);
    fetchMock.mockResolvedValueOnce(errorResponse(401, 'INVALID_REFRESH_TOKEN'));
    await Promise.all([bootstrapSession(), bootstrapSession()]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState().bootstrapped).toBe(true);
    expect(useAuthStore.getState().accessToken).toBeNull();
  });

  it('bootstrapSession: lỗi mạng vẫn kết thúc bootstrap (về /login thay vì treo Spinner)', async () => {
    markSession(true);
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await bootstrapSession();
    expect(useAuthStore.getState().bootstrapped).toBe(true);
  });
});
