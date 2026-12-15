// Bị xóa khỏi nhóm (member_removed): lần tải danh sách đang bay (khởi chạy trước khi bị xóa) không được ghi đè cache
// sau khi đã bỏ hội thoại; sau đó danh sách tải lại từ server.
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import type { ConversationSummary } from '../../lib/api/contract';
import { BOB, ME_ID, directConversation, member, summaryOf } from '../../test/fixtures';
import { dropFromList, patchMemberCursor, patchSummary } from './cache';
import { conversationKeys } from './conversations.api';

const summary = (id: string) => ({ id }) as unknown as ConversationSummary;
const ids = (qc: QueryClient) => qc.getQueryData<ConversationSummary[]>(conversationKeys.list)?.map((c) => c.id);

describe('conversations/cache', () => {
  it('dropFromList hủy lần tải đang bay rồi bỏ hội thoại; lần tải lại sau đó lấy bản mới từ server', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    let server = ['g1', 'd1'];
    const resolvers: (() => void)[] = [];
    const observer = new QueryObserver(qc, {
      queryKey: conversationKeys.list,
      queryFn: ({ signal }) => {
        const snapshot = server.map(summary); // server trả dữ liệu tại thời điểm nhận request
        return new Promise<ConversationSummary[]>((resolve, reject) => {
          signal.addEventListener('abort', () => {
            reject(new Error('aborted'));
          });
          resolvers.push(() => {
            resolve(snapshot);
          });
        });
      },
    });
    const unsubscribe = observer.subscribe(() => undefined);
    resolvers.shift()?.();
    await vi.waitFor(() => {
      expect(ids(qc)).toEqual(['g1', 'd1']);
    });

    void qc.invalidateQueries({ queryKey: conversationKeys.list });
    server = ['d1'];
    const dropped = dropFromList(qc, 'g1');
    resolvers.shift()?.(); // phản hồi cũ (còn g1) về muộn → phải bị bỏ qua
    await new Promise((r) => setTimeout(r, 0));
    expect(ids(qc)).toEqual(['d1']);
    await vi.waitFor(() => {
      expect(resolvers).toHaveLength(1); // đã khởi chạy lần tải lại
    });
    resolvers.shift()?.();
    await dropped;
    expect(ids(qc)).toEqual(['d1']);
    unsubscribe();
  });

  it('patchSummary cập nhật dòng và sắp lại theo lastMessageAt; trả false khi chưa có dòng', () => {
    const qc = new QueryClient();
    const a = summaryOf(directConversation({ id: 'a' }), { lastMessageAt: '2026-10-28T10:00:00.000Z' });
    const b = summaryOf(directConversation({ id: 'b' }), { lastMessageAt: '2026-10-28T09:00:00.000Z' });
    qc.setQueryData(conversationKeys.list, [a, b]);
    expect(patchSummary(qc, 'b', { lastMessageAt: '2026-10-28T11:00:00.000Z', hasUnread: true }, true)).toBe(true);
    expect(ids(qc)).toEqual(['b', 'a']);
    expect(qc.getQueryData<ConversationSummary[]>(conversationKeys.list)?.[0]?.hasUnread).toBe(true);
    expect(patchSummary(qc, 'zzz', { hasUnread: true }, false)).toBe(false);
  });

  it('patchMemberCursor chỉ tiến cursor (không lùi khi event đến trễ)', () => {
    const qc = new QueryClient();
    const conv = directConversation({ members: [member({ ...BOB, id: ME_ID }), member(BOB)] });
    qc.setQueryData(conversationKeys.one(conv.id), conv);
    const read = (key: 'lastReadMessageId') =>
      qc.getQueryData<typeof conv>(conversationKeys.one(conv.id))?.members.find((m) => m.userId === BOB.id)?.[key];
    patchMemberCursor(qc, conv.id, BOB.id, { lastReadMessageId: '6720a1b2c3d4e5f601234599' });
    expect(read('lastReadMessageId')).toBe('6720a1b2c3d4e5f601234599');
    patchMemberCursor(qc, conv.id, BOB.id, { lastReadMessageId: '6720a1b2c3d4e5f601234510' });
    expect(read('lastReadMessageId')).toBe('6720a1b2c3d4e5f601234599');
  });
});
