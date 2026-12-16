import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../../stores/auth.store';
import { ApiError, NetworkError, http, setTokenRefresher } from './http';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const fail = (code: string, message = 'x', details?: unknown) => ({
  success: false,
  error: { code, message, details },
});

describe('lib/api/http', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    useAuthStore.setState({ accessToken: null });
  });

  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
    setTokenRefresher(null);
  });

  const headersOf = (call: number) => new Headers(fetchMock.mock.calls[call]?.[1]?.headers);

  it('gắn Bearer từ auth store, base /api/v1 và trả `data` của { success, data }', async () => {
    useAuthStore.setState({ accessToken: 'tok-123' });
    fetchMock.mockResolvedValueOnce(json(200, { success: true, data: { ok: 1 } }));
    await expect(http('/users/me')).resolves.toEqual({ ok: 1 });
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/v1/users/me');
    expect(headersOf(0).get('Authorization')).toBe('Bearer tok-123');
  });

  it('auth:false không gắn Bearer; body JSON có Content-Type', async () => {
    useAuthStore.setState({ accessToken: 'tok-123' });
    fetchMock.mockResolvedValueOnce(json(200, { success: true }));
    await http('/auth/logout', { method: 'POST', auth: false, body: { refreshToken: 'r' } });
    expect(headersOf(0).get('Authorization')).toBeNull();
    expect(headersOf(0).get('Content-Type')).toBe('application/json');
  });

  it('FormData gửi nguyên văn, không tự đặt Content-Type (boundary multipart)', async () => {
    fetchMock.mockResolvedValueOnce(json(201, { success: true, data: { url: '/uploads/a.png' } }));
    const form = new FormData();
    form.append('file', new Blob(['x']), 'a.png');
    await http('/uploads', { method: 'POST', body: form });
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(form);
    expect(headersOf(0).get('Content-Type')).toBeNull();
  });

  it('{ success:false, error } → ApiError có code, status, details', async () => {
    fetchMock.mockResolvedValueOnce(json(400, fail('VALIDATION_ERROR', 'bad', [{ path: ['email'] }])));
    const err = (await http('/x').catch((e: unknown) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.code).toBe('VALIDATION_ERROR');
    expect(err.status).toBe(400);
    expect(err.details).toEqual([{ path: ['email'] }]);
  });

  it('401 INVALID_ACCESS_TOKEN → gọi refresher một lần rồi thử lại với token mới', async () => {
    useAuthStore.setState({ accessToken: 'old' });
    const refresher = vi.fn(() => Promise.resolve('new'));
    setTokenRefresher(refresher);
    fetchMock
      .mockResolvedValueOnce(json(401, fail('INVALID_ACCESS_TOKEN')))
      .mockResolvedValueOnce(json(200, { success: true, data: { ok: true } }));
    await expect(http('/users/me')).resolves.toEqual({ ok: true });
    expect(refresher).toHaveBeenCalledTimes(1);
    expect(headersOf(1).get('Authorization')).toBe('Bearer new');
  });

  it('401 INVALID_CREDENTIALS (đăng nhập sai) không refresh', async () => {
    const refresher = vi.fn(() => Promise.resolve('new'));
    setTokenRefresher(refresher);
    fetchMock.mockResolvedValueOnce(json(401, fail('INVALID_CREDENTIALS')));
    const err = (await http('/auth/login', { method: 'POST', auth: false }).catch((e: unknown) => e)) as ApiError;
    expect(err.code).toBe('INVALID_CREDENTIALS');
    expect(refresher).not.toHaveBeenCalled();
  });

  it('429 text thuần của express-rate-limit → RATE_LIMITED, retryAfterSec từ RateLimit-Reset', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('Too many requests, please try again later.', {
        status: 429,
        headers: { 'Content-Type': 'text/html', 'RateLimit-Reset': '42' },
      }),
    );
    const err = (await http('/auth/login').catch((e: unknown) => e)) as ApiError;
    expect(err.code).toBe('RATE_LIMITED');
    expect(err.retryAfterSec).toBe(42);
  });

  it('fetch lỗi mạng → NetworkError (không phải mã lỗi của server)', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(http('/x')).rejects.toBeInstanceOf(NetworkError);
  });
});
