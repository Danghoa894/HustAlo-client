import { describe, expect, it } from 'vitest';
import { vi as t } from '../../i18n/vi';
import type { LastMessagePreview } from '../../lib/api/contract';
import { BOB, BOB_ID, ME_ID, directConversation, groupConversation, summaryOf } from '../../test/fixtures';
import { conversationName, previewOf, rowLabel } from './summary';

const group = (over = {}) => summaryOf(groupConversation({ title: 'Nhóm HUSTALO' }), over);
const direct = (over = {}) => summaryOf(directConversation(), over);
const last = (over: Partial<LastMessagePreview> = {}): LastMessagePreview => ({
  id: '6720a1b2c3d4e5f6012345bb',
  senderId: ME_ID,
  type: 'TEXT',
  preview: 'Hẹn mai nhé',
  createdAt: '2026-10-28T08:00:00.000Z',
  recalledAt: null,
  ...over,
});

describe('dòng danh sách chat', () => {
  it('tên: GROUP → name; DIRECT → displayName người còn lại', () => {
    expect(conversationName(group())).toBe('Nhóm HUSTALO');
    expect(conversationName(direct())).toBe(BOB.displayName);
  });

  it('chưa có tin → "Chưa có tin nhắn"', () => {
    expect(previewOf(group(), ME_ID)).toBe(t.conversations.noMessages);
  });

  it('tin của mình "Bạn: "; DIRECT của người kia không tiền tố; GROUP của người khác "{tên}: "', () => {
    expect(previewOf(direct({ lastMessage: last() }), ME_ID)).toBe('Bạn: Hẹn mai nhé');
    expect(previewOf(direct({ lastMessage: last({ senderId: BOB_ID }) }), ME_ID)).toBe('Hẹn mai nhé');
    expect(previewOf(group({ lastMessage: last({ senderId: BOB_ID }) }), ME_ID)).toBe(
      `${BOB.displayName}: Hẹn mai nhé`,
    );
  });

  it('thu hồi → "Tin nhắn đã bị thu hồi"; ảnh → "[Hình ảnh]"', () => {
    expect(previewOf(direct({ lastMessage: last({ recalledAt: '2026-10-28T08:01:00.000Z' }) }), ME_ID)).toBe(
      `Bạn: ${t.conversations.revoked}`,
    );
    expect(previewOf(direct({ lastMessage: last({ type: 'IMAGE', preview: '[Hình ảnh]' }) }), ME_ID)).toBe(
      'Bạn: [Hình ảnh]',
    );
  });

  it('aria-label "{tên}, có tin chưa đọc, {preview}"; không chưa đọc thì bỏ phần đó', () => {
    expect(rowLabel(group({ hasUnread: true }), ME_ID)).toBe(
      `Nhóm HUSTALO, ${t.conversations.unread}, ${t.conversations.noMessages}`,
    );
    expect(rowLabel(group(), ME_ID)).toBe(`Nhóm HUSTALO, ${t.conversations.noMessages}`);
  });
});
