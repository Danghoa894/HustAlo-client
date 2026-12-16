import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../../stores/auth.store';
import { calledPath, errorResponse, fakeJwt, okResponse, requestBody, userMe } from '../../test/fixtures';
import { bootstrapSession, refreshAccessToken, resetRefreshStateForTest } from './refresh';
import { readRefreshToken, writeRefreshToken } from './token-storage';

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

  it('POST /auth/refresh { refreshToken } → lưu access token mới, xoay refresh token, nạp /users/me', async () => {
    writeRefreshToken('r-old');
    const access = fakeJwt();
    fetchMock
      .mockResolvedValueOnce(okResponse({ accessToken: access, refreshToken: 'r-new' }))
      .mockResolvedValueOnce(okResponse({ ...userMe(), _id: userMe().id }));
    await expect(refreshAccessToken()).resolves.toBe(access);
    expect(calledPath(fetchMock, 0)).toBe('/auth/refresh');
    expect(requestBody(fetchMock, 0)).toEqual({ refreshToken: 'r-old' });
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get('Authorization')).toBeNull();
    expect(calledPath(fetchMock, 1)).toBe('/users/me');
    expect(useAuthStore.getState().accessToken).toBe(access);
    expect(useAuthStore.getState().user?.username).toBe('alice');
    expect(readRefreshToken()).toBe('r-new');
  });

  it('không có refresh token → null, không gọi server', async () => {
    await expect(refreshAccessToken()).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('nhiều lời gọi đồng thời trong một tab chỉ gửi một request', async () => {
    writeRefreshToken('r');
    useAuthStore.setState({ user: userMe() });
    const access = fakeJwt();
    fetchMock.mockResolvedValueOnce(okResponse({ accessToken: access, refreshToken: 'r2' }));
    const all = await Promise.all([refreshAccessToken(), refreshAccessToken(), refreshAccessToken()]);
    expect(all).toEqual([access, access, access]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('chạy trong Web Lock "hustalo-refresh" khi trình duyệt hỗ trợ', async () => {
    writeRefreshToken('r');
    useAuthStore.setState({ user: userMe() });
    const request = vi.fn((_name: string, cb: () => Promise<unknown>) => cb());
    Object.defineProperty(navigator, 'locks', { configurable: true, value: { request } });
    try {
      fetchMock.mockResolvedValueOnce(okResponse({ accessToken: fakeJwt(), refreshToken: 'r2' }));
      await refreshAccessToken();
      expect(request).toHaveBeenCalledWith('hustalo-refresh', expect.any(Function));
    } finally {
      Reflect.deleteProperty(navigator, 'locks');
    }
  });

  it('401 INVALID_REFRESH_TOKEN → null (phiên không còn hợp lệ)', async () => {
    writeRefreshToken('r');
    fetchMock.mockResolvedValueOnce(errorResponse(401, 'INVALID_REFRESH_TOKEN'));
    await expect(refreshAccessToken()).resolves.toBeNull();
  });

  it('bootstrapSession: refresh một lần lúc khởi động rồi đánh dấu bootstrapped, kể cả khi 401', async () => {
    writeRefreshToken('r');
    fetchMock.mockResolvedValueOnce(errorResponse(401, 'INVALID_REFRESH_TOKEN'));
    await Promise.all([bootstrapSession(), bootstrapSession()]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState().bootstrapped).toBe(true);
    expect(useAuthStore.getState().accessToken).toBeNull();
  });

  it('bootstrapSession: lỗi mạng vẫn kết thúc bootstrap (về /login thay vì treo Spinner)', async () => {
    writeRefreshToken('r');
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await bootstrapSession();
    expect(useAuthStore.getState().bootstrapped).toBe(true);
  });
});
