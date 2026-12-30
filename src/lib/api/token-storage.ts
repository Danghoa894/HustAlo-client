// client/src/lib/api/token-storage.ts — refresh token nằm trong cookie HttpOnly do hustalo-server đặt (trình duyệt tự gửi
// tới /auth/*), JavaScript không đọc được. localStorage chỉ giữ cờ "đã đăng nhập" (dùng chung mọi tab, không phải bí
// mật) để khách chưa đăng nhập không phải gọi /auth/refresh. Access token vẫn chỉ nằm trong RAM (auth.store).
const KEY = 'hustalo.session';
/** Bản cũ lưu refresh token ở đây: xóa khi khởi động. */
const LEGACY_KEY = 'hustalo.refreshToken';

export function hasSession(): boolean {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return true; // localStorage bị chặn: để server quyết định theo cookie
  }
}

export function markSession(active: boolean): void {
  try {
    if (active) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch {
    // localStorage bị chặn: hasSession() luôn trả true.
  }
}

export function removeLegacyRefreshToken(): void {
  try {
    localStorage.removeItem(LEGACY_KEY);
  } catch {
    // localStorage bị chặn: không có gì để xóa.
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
