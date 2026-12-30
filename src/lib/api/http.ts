// client/src/lib/api/http.ts — fetch wrapper cho hustalo-server:
// - Thành công: body `{ success: true, data }` → trả `data` (204 / không có data → undefined).
// - Lỗi: body `{ success: false, error: { code, message, details } }` → ApiError. 429 của express-rate-limit trả
//   text thuần → ApiError('RATE_LIMITED').
// - Bearer access token (chỉ trong RAM). 401 INVALID_ACCESS_TOKEN → refresh một lần (setTokenRefresher, refresh.ts)
//   rồi gửi lại.
// - Body FormData (upload) gửi nguyên văn để trình duyệt tự đặt boundary multipart.
import type { ErrorCode } from './contract';
import { useAuthStore } from '../../stores/auth.store';

export const API_BASE: string = import.meta.env.VITE_API_URL ?? '/api/v1';

export class ApiError extends Error {
  override name = 'ApiError';
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
    /** Header Retry-After / RateLimit-Reset (giây) khi 429. */
    readonly retryAfterSec?: number,
  ) {
    super(message);
  }
}

/** Không gửi được request (mất mạng, DNS…): không phải mã lỗi của server. */
export class NetworkError extends Error {
  override name = 'NetworkError';
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  /** false: không gắn Bearer (đăng nhập, đăng ký, refresh, logout). */
  auth?: boolean;
  signal?: AbortSignal;
}

type TokenRefresher = () => Promise<string | null>;
let refresher: TokenRefresher | null = null;

export function setTokenRefresher(fn: TokenRefresher | null): void {
  refresher = fn;
}

/** Mã lỗi 401 của auth.middleware.ts nghĩa là access token hết hạn/không hợp lệ → thử refresh. */
const REFRESHABLE = new Set<ErrorCode>(['INVALID_ACCESS_TOKEN', 'AUTH_REQUIRED']);

async function send(path: string, opts: RequestOptions, token: string | null): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json', ...opts.headers };
  const isForm = typeof FormData !== 'undefined' && opts.body instanceof FormData;
  if (opts.body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
  if (opts.auth !== false && token) headers.Authorization = `Bearer ${token}`;
  try {
    return await fetch(`${API_BASE}${path}`, {
      method: opts.method ?? 'GET',
      headers,
      credentials: 'include', // cookie refresh token (server giới hạn ở /api/v1/auth)
      ...(opts.body === undefined ? {} : { body: isForm ? (opts.body as FormData) : JSON.stringify(opts.body) }),
      ...(opts.signal ? { signal: opts.signal } : {}),
    });
  } catch {
    throw new NetworkError('fetch failed');
  }
}

function retryAfter(res: Response): number | undefined {
  for (const name of ['Retry-After', 'RateLimit-Reset']) {
    const n = Number(res.headers.get(name));
    if (Number.isFinite(n) && n > 0) return Math.ceil(n);
  }
  return undefined;
}

export async function toApiError(res: Response): Promise<ApiError> {
  const wait = retryAfter(res);
  let text = '';
  try {
    text = await res.text();
    const body = JSON.parse(text) as { error?: { code?: string; message?: string; details?: unknown } };
    if (body.error?.code) {
      return new ApiError(res.status, body.error.code, body.error.message ?? '', body.error.details, wait);
    }
  } catch {
    // body không phải JSON (vd. 429 của express-rate-limit)
  }
  if (res.status === 429) return new ApiError(429, 'RATE_LIMITED', text || res.statusText, undefined, wait);
  return new ApiError(res.status, res.status >= 500 ? 'INTERNAL_SERVER_ERROR' : 'UNKNOWN_ERROR', res.statusText);
}

async function unwrap<T>(res: Response): Promise<T> {
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  if (!text) return undefined as T;
  const body = JSON.parse(text) as { data?: T };
  return body.data as T;
}

export async function http<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  let res = await send(path, opts, useAuthStore.getState().accessToken);
  if (!res.ok) {
    const err = await toApiError(res);
    if (res.status === 401 && REFRESHABLE.has(err.code) && opts.auth !== false && refresher) {
      const fresh = await refresher();
      if (!fresh) throw err;
      res = await send(path, opts, fresh);
      if (!res.ok) throw await toApiError(res);
    } else {
      throw err;
    }
  }
  return unwrap<T>(res);
}
