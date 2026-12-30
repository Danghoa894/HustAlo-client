// client/src/lib/api/refresh.ts — xoay access token qua POST /auth/refresh. Refresh token nằm trong cookie HttpOnly: trình
// duyệt tự gửi, server trả access token mới và xoay cookie, token cũ mất hiệu lực.
// - Web Locks 'hustalo-refresh': mỗi lúc chỉ một tab refresh; request chỉ gửi SAU khi có khóa nên tab đến sau
//   dùng cookie tab trước vừa xoay (tránh 401 do dùng token đã bị thay).
// - Trong một tab: gộp các lời gọi đồng thời thành một request.
// - 401 → null; người gọi quyết định đăng xuất hay mở SessionModal.
// - Lúc khởi động (chưa có user trong RAM) nạp hồ sơ GET /users/me.
import type { RefreshResponse, UserMe } from './contract';
import { toUserMe } from './mappers';
import { useAuthStore } from '../../stores/auth.store';
import { ApiError, http, setTokenRefresher } from './http';
import { hasSession, removeLegacyRefreshToken } from './token-storage';

const LOCK_NAME = 'hustalo-refresh';

let inflight: Promise<string | null> | null = null;
let bootstrapping: Promise<void> | null = null;

function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const locks = (globalThis.navigator as Navigator | undefined)?.locks;
  return locks ? (locks.request(LOCK_NAME, fn) as Promise<T>) : fn();
}

async function doRefresh(): Promise<string | null> {
  if (!hasSession()) return null;
  let session: RefreshResponse;
  try {
    session = await http<RefreshResponse>('/auth/refresh', { method: 'POST', auth: false });
  } catch (err) {
    if (err instanceof ApiError && (err.status === 401 || err.status === 400)) return null;
    throw err;
  }
  useAuthStore.getState().setSession(session);
  if (!useAuthStore.getState().user) {
    const me = toUserMe(await http<unknown>('/users/me'));
    useAuthStore.getState().setUser(me satisfies UserMe);
  }
  return session.accessToken;
}

export function refreshAccessToken(): Promise<string | null> {
  inflight ??= withLock(doRefresh).finally(() => {
    inflight = null;
  });
  return inflight;
}

/** RequireAuth: thử khôi phục phiên một lần lúc khởi động app. Không bao giờ reject. */
export function bootstrapSession(): Promise<void> {
  bootstrapping ??= refreshAccessToken()
    .then(
      () => undefined,
      () => undefined,
    )
    .finally(() => {
      useAuthStore.getState().markBootstrapped();
    });
  return bootstrapping;
}

/** http.ts: REST trả 401 INVALID_ACCESS_TOKEN → refresh; thất bại → SessionModal "Phiên đăng nhập đã hết hạn…". */
export function installTokenRefresher(): void {
  removeLegacyRefreshToken();
  setTokenRefresher(async () => {
    const token = await refreshAccessToken();
    if (!token) useAuthStore.getState().endSession('EXPIRED');
    return token;
  });
}

export function resetRefreshStateForTest(): void {
  inflight = null;
  bootstrapping = null;
}
