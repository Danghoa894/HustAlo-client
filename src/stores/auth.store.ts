// client/src/stores/auth.store.ts — access token CHỈ trong RAM, user, expiresAt (JWT exp). Refresh token do
// lib/api/token-storage.ts giữ (server trả trong body). `bootstrapped`: đã thử khôi phục phiên lúc khởi động.
// `sessionEnded`: phiên hết hạn ngoài ý muốn → SessionModal.
import type { UserMe } from '../lib/api/contract';
import { jwtExpiresAt, writeRefreshToken } from '../lib/api/token-storage';
import { create } from 'zustand';

export type SessionEndReason = 'EXPIRED';

export interface SessionInput {
  accessToken: string;
  refreshToken: string;
  user?: UserMe;
}

export interface AuthState {
  accessToken: string | null;
  /** Epoch ms hết hạn access token (claim exp). */
  expiresAt: number | null;
  user: UserMe | null;
  bootstrapped: boolean;
  sessionEnded: SessionEndReason | null;
  /** Người dùng chủ động đăng xuất: RequireAuth về /login, không kèm ?next=. */
  signedOut: boolean;
  setSession: (session: SessionInput) => void;
  setUser: (user: UserMe) => void;
  clearSession: () => void;
  signOut: () => void;
  /** Xóa phiên và mở SessionModal. */
  endSession: (reason: SessionEndReason) => void;
  dismissSessionEnded: () => void;
  markBootstrapped: () => void;
}

const EMPTY = { accessToken: null, expiresAt: null, user: null } as const;

export const useAuthStore = create<AuthState>((set) => ({
  ...EMPTY,
  bootstrapped: false,
  sessionEnded: null,
  signedOut: false,
  setSession: (s) => {
    writeRefreshToken(s.refreshToken);
    set((prev) => ({
      accessToken: s.accessToken,
      expiresAt: jwtExpiresAt(s.accessToken),
      user: s.user ?? prev.user,
      bootstrapped: true,
      sessionEnded: null,
      signedOut: false,
    }));
  },
  setUser: (user) => {
    set({ user });
  },
  clearSession: () => {
    writeRefreshToken(null);
    set({ ...EMPTY, bootstrapped: true });
  },
  signOut: () => {
    writeRefreshToken(null);
    set({ ...EMPTY, bootstrapped: true, signedOut: true });
  },
  endSession: (reason) => {
    writeRefreshToken(null);
    set({ ...EMPTY, bootstrapped: true, sessionEnded: reason });
  },
  dismissSessionEnded: () => {
    set({ sessionEnded: null });
  },
  markBootstrapped: () => {
    set({ bootstrapped: true });
  },
}));
