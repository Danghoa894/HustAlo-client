// client/src/features/auth/useSessionLifecycle.ts — vòng đời phiên phía client:
// - có token → socket.connect(); token đổi → disconnect + connect (handshake đọc token mới); hết phiên → disconnect.
// - refresh chủ động trước exp ACCESS_TOKEN_REFRESH_SKEW_S.
// - connect_error INVALID_ACCESS_TOKEN / AUTH_REQUIRED (io.use của server) → refresh một lần cho mỗi token;
//   refresh thất bại → SessionModal EXPIRED.
import { ACCESS_TOKEN_REFRESH_SKEW_S } from '../../lib/api/contract';
import { useEffect, useRef } from 'react';
import { refreshAccessToken } from '../../lib/api/refresh';
import { bindConnectionState, socket } from '../../lib/socket/socket';
import { useAuthStore } from '../../stores/auth.store';
import { useSocketStore } from '../../stores/socket.store';

async function recover(): Promise<void> {
  try {
    const token = await refreshAccessToken();
    if (!token) useAuthStore.getState().endSession('EXPIRED');
  } catch {
    // Lỗi mạng/5xx: giữ phiên; socket tự reconnect và gặp lại lỗi xác thực thì thử lần nữa.
  }
}

const AUTH_ERRORS = new Set(['INVALID_ACCESS_TOKEN', 'AUTH_REQUIRED']);

export function useSessionLifecycle(): void {
  const token = useAuthStore((s) => s.accessToken);
  const expiresAt = useAuthStore((s) => s.expiresAt);
  const prevToken = useRef<string | null>(null);
  /** Token đã dùng cho lần phục hồi sau connect_error — tránh vòng lặp refresh vô hạn. */
  const recoveredFor = useRef<string | null>(null);

  useEffect(() => bindConnectionState(socket), []);

  useEffect(() => {
    const prev = prevToken.current;
    prevToken.current = token;
    if (token === prev) return;
    if (!token) {
      socket.disconnect();
      return;
    }
    if (prev) socket.disconnect();
    socket.connect();
  }, [token]);

  useEffect(() => {
    if (!token || expiresAt === null) return;
    const delay = Math.max(0, expiresAt - ACCESS_TOKEN_REFRESH_SKEW_S * 1000 - Date.now());
    const timer = setTimeout(() => void recover(), delay);
    return () => {
      clearTimeout(timer);
    };
  }, [token, expiresAt]);

  useEffect(() => {
    const onConnectError = (err: Error) => {
      if (!AUTH_ERRORS.has(err.message)) return;
      const current = useAuthStore.getState().accessToken;
      if (!current) return;
      useSocketStore.getState().setConnectionState('expired');
      if (recoveredFor.current === current) {
        useAuthStore.getState().endSession('EXPIRED');
        return;
      }
      recoveredFor.current = current;
      void recover();
    };
    const onDisconnect = (reason: string) => {
      // Server chủ động ngắt không tự reconnect → refresh rồi connect lại theo token mới.
      if (reason === 'io server disconnect' && useAuthStore.getState().accessToken) void recover();
    };
    socket.on('connect_error', onConnectError);
    socket.on('disconnect', onDisconnect);
    return () => {
      socket.off('connect_error', onConnectError);
      socket.off('disconnect', onDisconnect);
    };
  }, []);
}
