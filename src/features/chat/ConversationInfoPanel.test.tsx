import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { vi as labels } from '../../i18n/vi';
import type { Conversation, UserPublic } from '../../lib/api/contract';
import { BOB_ID, CAROL_ID, ME_ID, message } from '../../test/fixtures';
import { ConversationInfoPanel } from './ConversationInfoPanel';

afterEach(() => {
  cleanup();
});

function makeUser(id: string, displayName: string): UserPublic {
  return {
    id,
    username: displayName.toLowerCase(),
    displayName,
    avatarUrl: null,
    lastSeenAt: null,
  };
}

describe('ConversationInfoPanel', () => {
  it('hiển thị ảnh và tệp đã chia sẻ trong hội thoại 1-1, bỏ tin đã thu hồi và mở ImageLightbox khi bấm ảnh', () => {
    const conv: Conversation = {
      id: '6720a1b2c3d4e5f601234901',
      type: 'DIRECT',
      title: null,
      avatarUrl: null,
      createdBy: ME_ID,
      memberCount: 2,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      members: [
        {
          userId: ME_ID,
          user: makeUser(ME_ID, 'Alice'),
          role: 'MEMBER',
          joinedAt: '2026-01-01T00:00:00.000Z',
          lastReadMessageId: null,
          lastDeliveredMessageId: null,
        },
        {
          userId: BOB_ID,
          user: makeUser(BOB_ID, 'Bob'),
          role: 'MEMBER',
          joinedAt: '2026-01-01T00:00:00.000Z',
          lastReadMessageId: null,
          lastDeliveredMessageId: null,
        },
      ],
    };

    const messages = [
      message('6720a1b2c3d4e5f601234911', {
        senderId: BOB_ID,
        type: 'IMAGE',
        content: null,
        file: { url: '/uploads/pic.png', name: 'pic.png', mimeType: 'image/png', size: 2048 },
      }),
      message('6720a1b2c3d4e5f601234912', {
        senderId: ME_ID,
        type: 'FILE',
        content: null,
        file: { url: '/uploads/doc.pdf', name: 'doc.pdf', mimeType: 'application/pdf', size: 4096 },
      }),
      message('6720a1b2c3d4e5f601234913', {
        senderId: BOB_ID,
        type: 'IMAGE',
        content: null,
        recalledAt: '2026-01-01T01:00:00.000Z',
        file: { url: '/uploads/old.png', name: 'old.png', mimeType: 'image/png', size: 1000 },
      }),
    ];

    const onClose = vi.fn();
    render(<ConversationInfoPanel conversation={conv} meId={ME_ID} messages={messages} onClose={onClose} />);

    expect(screen.getByText('@bob')).toBeInTheDocument();
    expect(screen.getByText(labels.chat.infoPanel.photos(1))).toBeInTheDocument();
    expect(screen.getByText(labels.chat.infoPanel.files(1))).toBeInTheDocument();
    expect(screen.getByText('doc.pdf')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: labels.chat.openImage('pic.png') }));
    expect(screen.getByRole('dialog', { name: 'pic.png' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: labels.chat.lightbox.close }));
    expect(screen.queryByRole('dialog', { name: 'pic.png' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: labels.common.close }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('hiển thị danh sách thành viên nhóm kèm vai trò trưởng nhóm và trạng thái trống khi chưa có ảnh/tệp', () => {
    const conv: Conversation = {
      id: '6720a1b2c3d4e5f601234902',
      type: 'GROUP',
      title: 'Nhóm HustAlo',
      avatarUrl: null,
      createdBy: ME_ID,
      memberCount: 3,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      members: [
        {
          userId: ME_ID,
          user: makeUser(ME_ID, 'Alice'),
          role: 'OWNER',
          joinedAt: '2026-01-01T00:00:00.000Z',
          lastReadMessageId: null,
          lastDeliveredMessageId: null,
        },
        {
          userId: BOB_ID,
          user: makeUser(BOB_ID, 'Bob'),
          role: 'MEMBER',
          joinedAt: '2026-01-02T00:00:00.000Z',
          lastReadMessageId: null,
          lastDeliveredMessageId: null,
        },
        {
          userId: CAROL_ID,
          user: makeUser(CAROL_ID, 'Carol'),
          role: 'MEMBER',
          joinedAt: '2026-01-03T00:00:00.000Z',
          lastReadMessageId: null,
          lastDeliveredMessageId: null,
        },
      ],
    };

    render(<ConversationInfoPanel conversation={conv} meId={ME_ID} messages={[]} onClose={vi.fn()} />);

    expect(screen.getByText('Nhóm HustAlo')).toBeInTheDocument();
    expect(screen.getByText(labels.chat.infoPanel.members(3))).toBeInTheDocument();
    expect(screen.getByText(labels.groups.roles.OWNER)).toBeInTheDocument();
    expect(screen.getByText(labels.chat.infoPanel.noPhotos)).toBeInTheDocument();
    expect(screen.getByText(labels.chat.infoPanel.noFiles)).toBeInTheDocument();
  });
});
