// client/src/features/calls/calls.api.ts — lịch sử cuộc gọi GET /calls (100 cuộc gần nhất, server populate người gọi /
// người nhận), cache Q['calls'] cho tab "Cuộc gọi"; GET /users/:id để lấy tên người gọi khi có call:invite.
import type { CallRecord, UserPublic } from '../../lib/api/contract';
import { http } from '../../lib/api/http';
import { toCallRecord, toUser } from '../../lib/api/mappers';

export const callsKey = ['calls'] as const;

export const callsApi = {
  list: async (meId: string): Promise<CallRecord[]> =>
    (await http<unknown[]>('/calls')).map((c) => toCallRecord(c, meId)),
  user: async (userId: string): Promise<UserPublic> =>
    toUser(await http<unknown>(`/users/${encodeURIComponent(userId)}`)),
};
