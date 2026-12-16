import { describe, expect, it } from 'vitest';
import { MESSAGE_EDIT_WINDOW_MS, MESSAGE_RECALL_WINDOW_MS } from '../../lib/api/contract';
import { recordServerTime, resetServerClockForTest, serverNow } from '../../lib/time/server-clock';
import { BOB_ID, ME_ID, message } from '../../test/fixtures';
import { canEdit, canEditOrRecall, canRecall, hasMessageActions, mergeMessages } from './message-state';

const id = (n: number) => `6720a1b2c3d4e5f6012345${String(n).padStart(2, '0')}`;
const at = (iso: string) => ({ createdAt: iso });

describe('hợp nhất tin', () => {
  it('sắp theo (createdAt, id) dù đến sai thứ tự; trùng id → giữ một', () => {
    const a = message(id(1), at('2026-10-28T10:00:00.000Z'));
    const b = message(id(2), at('2026-10-28T10:00:00.000Z')); // cùng mili-giây, id lớn hơn
    const c = message(id(3), at('2026-10-28T09:59:59.000Z'));
    expect(mergeMessages([b], [c, a, b]).map((m) => m.id)).toEqual([id(3), id(1), id(2)]);
  });

  it('bản mới hơn của cùng tin (sửa / thu hồi) thay bản cũ', () => {
    const a = message(id(1));
    const edited = { ...a, content: 'mới', editedAt: '2026-10-28T10:01:00.000Z' };
    expect(mergeMessages([a], [edited])[0]?.content).toBe('mới');
  });

  it('message:updated không populate sender → giữ tên người gửi đã có', () => {
    const a = message(id(1), { senderId: BOB_ID, sender: { id: BOB_ID, displayName: 'Bob', avatarUrl: null } });
    const bare = { ...a, content: 'sửa', sender: { id: BOB_ID, displayName: '', avatarUrl: null } };
    expect(mergeMessages([a], [bare])[0]?.sender.displayName).toBe('Bob');
  });
});

describe('cửa sổ sửa (15 phút) / thu hồi (24 giờ) theo message.service.ts', () => {
  const sent = Date.parse('2026-10-28T10:00:00.000Z');
  const mine = message(id(1), at(new Date(sent).toISOString()));

  it('sửa: chỉ tin TEXT của mình, chưa thu hồi, trong 15 phút', () => {
    expect(canEdit(mine, ME_ID, sent + MESSAGE_EDIT_WINDOW_MS - 1)).toBe(true);
    expect(canEdit(mine, ME_ID, sent + MESSAGE_EDIT_WINDOW_MS + 1)).toBe(false);
    expect(canEdit({ ...mine, senderId: BOB_ID }, ME_ID, sent)).toBe(false);
    expect(canEdit({ ...mine, type: 'IMAGE' }, ME_ID, sent)).toBe(false);
    expect(canEdit({ ...mine, recalledAt: new Date(sent).toISOString() }, ME_ID, sent)).toBe(false);
  });

  it('thu hồi: tin của mình (cả ảnh/tệp) trong 24 giờ', () => {
    expect(canRecall({ ...mine, type: 'FILE' }, ME_ID, sent + MESSAGE_EDIT_WINDOW_MS + 1)).toBe(true);
    expect(canRecall(mine, ME_ID, sent + MESSAGE_RECALL_WINDOW_MS + 1)).toBe(false);
    expect(canRecall({ ...mine, senderId: BOB_ID }, ME_ID, sent)).toBe(false);
  });

  it('tin của người khác vẫn có menu (Trả lời, Sao chép); tin đã thu hồi thì không', () => {
    expect(hasMessageActions({ ...mine, senderId: BOB_ID }, ME_ID, sent)).toBe(true);
    expect(hasMessageActions({ ...mine, recalledAt: new Date(sent).toISOString() }, ME_ID, sent)).toBe(false);
  });

  it('đồng hồ máy lệch -10 phút: dùng ước lượng giờ server (median 5 mẫu)', () => {
    resetServerClockForTest();
    const local = Date.parse('2026-10-28T10:00:00.000Z');
    for (const d of [0, 1, 2, 3, 4]) recordServerTime(new Date(local + 600_000 + d).toISOString(), local);
    expect(Math.abs(serverNow(local) - (local + 600_002))).toBeLessThanOrEqual(2);
    const old = message(id(2), at(new Date(local + 600_000 - 16 * 60_000).toISOString()));
    expect(canEdit(old, ME_ID, serverNow(local))).toBe(false);
    expect(canEditOrRecall(old, ME_ID, serverNow(local))).toBe(true);
  });
});
