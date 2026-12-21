import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { vi as labels } from '../../i18n/vi';
import type { Conversation, UserPublic } from '../../lib/api/contract';
import { useAuthStore } from '../../stores/auth.store';
import { useUiStore } from '../../stores/ui.store';
import { BOB_ID, CAROL_ID, ME_ID, okResponse } from '../../test/fixtures';
import { RoomMenu } from '../chat/RoomMenu';
import { conversationKeys } from '../conversations/conversations.api';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useAuthStore.getState().clearSession();
  useUiStore.setState({ toasts: [] });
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

function makeGroup(myRole: 'OWNER' | 'MEMBER'): Conversation {
  return {
    id: '6720a1b2c3d4e5f601234999',
    type: 'GROUP',
    title: 'Nhóm Đồ Án',
    avatarUrl: null,
    createdBy: myRole === 'OWNER' ? ME_ID : BOB_ID,
    memberCount: 3,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    members: [
      {
        userId: ME_ID,
        user: makeUser(ME_ID, 'Alice'),
        role: myRole,
        joinedAt: '2026-01-01T00:00:00.000Z',
        lastReadMessageId: null,
        lastDeliveredMessageId: null,
      },
      {
        userId: BOB_ID,
        user: makeUser(BOB_ID, 'Bob'),
        role: myRole === 'OWNER' ? 'MEMBER' : 'OWNER',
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
}

describe('RoomMenu — Rời nhóm', () => {
  it('thành viên xác nhận rời nhóm → gọi POST /conversations/:id/leave và điều hướng về /chats', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(okResponse({ left: true, newOwnerId: null }));

    useAuthStore.getState().setSession({
      accessToken: 'token-1',
      refreshToken: 'refresh-1',
      user: { ...makeUser(ME_ID, 'Alice'), email: 'alice@example.com' },
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const conv = makeGroup('MEMBER');
    qc.setQueryData(conversationKeys.list, [
      {
        id: conv.id,
        type: 'GROUP',
        title: conv.title,
        avatarUrl: null,
        members: conv.members,
        memberCount: 3,
        lastMessage: null,
        lastMessageAt: conv.updatedAt,
        hasUnread: false,
        myLastReadMessageId: null,
      },
    ]);

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[`/chats/${conv.id}`]}>
          <Routes>
            <Route path="/chats/:id" element={<RoomMenu conversation={conv} />} />
            <Route path="/chats" element={<div>Danh sách trò chuyện</div>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: labels.chat.roomOptions }));
    fireEvent.click(screen.getByRole('menuitem', { name: labels.groups.leave }));
    expect(screen.getByText(labels.groups.confirmLeave)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: labels.groups.leave }));

    await waitFor(() => {
      expect(screen.getByText('Danh sách trò chuyện')).toBeInTheDocument();
    });
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining(`/conversations/${conv.id}/leave`),
      expect.objectContaining({ method: 'POST' }),
    );
    expect(qc.getQueryData(conversationKeys.list)).toEqual([]);
  });

  it('trưởng nhóm thấy thông báo chuyển quyền khi mở xác nhận rời nhóm', () => {
    useAuthStore.getState().setSession({
      accessToken: 'token-1',
      refreshToken: 'refresh-1',
      user: { ...makeUser(ME_ID, 'Alice'), email: 'alice@example.com' },
    });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const conv = makeGroup('OWNER');

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[`/chats/${conv.id}`]}>
          <RoomMenu conversation={conv} />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: labels.chat.roomOptions }));
    fireEvent.click(screen.getByRole('menuitem', { name: labels.groups.leave }));
    expect(screen.getByText(labels.groups.confirmLeaveOwner)).toBeInTheDocument();
  });
});
