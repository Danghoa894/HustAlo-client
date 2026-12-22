// client/src/features/auth/auth.api.ts — REST /auth/* và hồ sơ /users/me của hustalo-server (query key ['me']).
import type { AuthResponse, LoginRequest, RegisterRequest, UpdateMeRequest, UserMe } from '../../lib/api/contract';
import { http } from '../../lib/api/http';
import { toUserMe } from '../../lib/api/mappers';
import { readRefreshToken } from '../../lib/api/token-storage';

export const ME_QUERY_KEY = ['me'] as const;

interface RawAuth {
  user: unknown;
  accessToken: string;
  refreshToken: string;
}

const toAuth = (r: RawAuth): AuthResponse => ({
  user: toUserMe(r.user),
  accessToken: r.accessToken,
  refreshToken: r.refreshToken,
});

export interface AvailabilityResponse {
  usernameAvailable?: boolean;
  displayNameAvailable?: boolean;
}

export interface SendOtpResponse {
  sent: boolean;
  delivered: boolean;
  expiresInSec: number;
  devOtp?: string;
}

export const authApi = {
  checkAvailability: (q: { username?: string; displayName?: string }): Promise<AvailabilityResponse> => {
    const params = new URLSearchParams();
    if (q.username) params.set('username', q.username);
    if (q.displayName) params.set('displayName', q.displayName);
    return http<AvailabilityResponse>(`/auth/check-availability?${params.toString()}`, { auth: false });
  },
  sendOtp: (email: string): Promise<SendOtpResponse> =>
    http<SendOtpResponse>('/auth/send-otp', { method: 'POST', body: { email }, auth: false }),
  verifyOtp: (email: string, code: string): Promise<{ verified: boolean }> =>
    http<{ verified: boolean }>('/auth/verify-otp', { method: 'POST', body: { email, code }, auth: false }),
  login: async (body: LoginRequest) =>
    toAuth(await http<RawAuth>('/auth/login', { method: 'POST', body, auth: false })),
  register: async (body: RegisterRequest) =>
    toAuth(await http<RawAuth>('/auth/register', { method: 'POST', body, auth: false })),
  /** Xóa session của refresh token hiện tại ở server (auth.service.ts logout). */
  logout: async () => {
    const refreshToken = readRefreshToken();
    if (refreshToken) await http<undefined>('/auth/logout', { method: 'POST', auth: false, body: { refreshToken } });
  },
  me: async (): Promise<UserMe> => toUserMe(await http<unknown>('/users/me')),
  updateMe: async (body: UpdateMeRequest): Promise<UserMe> =>
    toUserMe(await http<unknown>('/users/me', { method: 'PATCH', body })),
  /** multipart field `avatar`, chỉ ảnh (config/upload.ts uploadImage). */
  uploadAvatar: async (file: File): Promise<UserMe> => {
    const form = new FormData();
    form.append('avatar', file);
    return toUserMe(await http<unknown>('/users/me/avatar', { method: 'POST', body: form }));
  },
  removeAvatar: async (): Promise<UserMe> => toUserMe(await http<unknown>('/users/me/avatar', { method: 'DELETE' })),
  changePassword: (body: { currentPassword: string; newPassword: string }): Promise<{ changed: boolean }> =>
    http<{ changed: boolean }>('/auth/change-password', { method: 'POST', body }),
};
