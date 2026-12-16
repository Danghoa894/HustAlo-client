// client/src/lib/api/token-storage.ts — refresh token của hustalo-server được trả trong body (không phải cookie
// httpOnly) nên client phải tự giữ để khôi phục phiên sau khi tải lại trang. Lưu localStorage (dùng chung mọi tab);
// access token vẫn chỉ nằm trong RAM (auth.store).
const KEY = 'hustalo.refreshToken';

export function readRefreshToken(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function writeRefreshToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(KEY, token);
    else localStorage.removeItem(KEY);
  } catch {
    // localStorage bị chặn: phiên chỉ sống tới khi đóng tab.
  }
}

/** `exp` (epoch ms) của JWT access token; không đọc được → null. */
export function jwtExpiresAt(token: string): number | null {
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    const json = atob(
      part
        .replace(/-/g, '+')
        .replace(/_/g, '/')
        .padEnd(Math.ceil(part.length / 4) * 4, '='),
    );
    const exp = (JSON.parse(json) as { exp?: unknown }).exp;
    return typeof exp === 'number' ? exp * 1000 : null;
  } catch {
    return null;
  }
}
