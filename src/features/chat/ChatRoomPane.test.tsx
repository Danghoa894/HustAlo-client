import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { vi as t } from '../../i18n/vi';
import { EVENTS, type Conversation, type ConversationSummary } from '../../lib/api/contract';
import { useAuthStore } from '../../stores/auth.store';
import { useSocketStore } from '../../stores/socket.store';
import {
  BOB_ID,
  CONV_ID as CONV,
  ME_ID as ME,
  errorResponse,
  groupConversation,
  okResponse,
  rawConversation,
  summaryOf,
  urlOf,
  userMe,
} from '../../test/fixtures';
import type { FakeSocket } from '../../test/fake-socket';
import { currentPath, renderPage } from '../../test/render';

const fake = vi.hoisted(() => ({ socket: null as unknown as FakeSocket }));
vi.mock('../../lib/socket/socket', async () => {
  const { FakeSocket: Fake } = await import('../../test/fake-socket');
  fake.socket = new Fake();
  return { socket: fake.socket, bindConnectionState: () => () => undefined };
});
const emitMock = vi.hoisted(() => vi.fn(() => Promise.resolve({ ok: true })));
vi.mock('../../lib/socket/emit', () => ({ emitWithAck: emitMock, emitFireAndForget: vi.fn() }));

const { ChatRoomPane } = await import('./ChatRoomPane');
const { useConversationEvents } = await import('../conversations/useConversationEvents');

const group: Conversation = groupConversation({ title: 'Dự án' });
const serveGroup = (input: unknown) =>
  Promise.resolve(
    urlOf(input).endsWith(`/conversations/${CONV}`)
      ? okResponse(rawConversation(group))
      : urlOf(input).includes('/messages')
        ? okResponse({ items: [], meta: { hasMore: false, nextCursor: null } })
        : okResponse([]),
  );

describe('ChatRoomPane', () => {
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    useAuthStore.setState({ accessToken: 'tok', user: userMe(), bootstrapped: true });
    useSocketStore.setState({ connectionState: 'connected' });
    emitMock.mockClear();
  });
  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });

  const open = (id: string) => renderPage(<ChatRoomPane />, { path: '/chats/:conversationId', at: `/chats/${id}` });

  it('mobile: tìm tin và thông tin hội thoại nằm trong menu ⋯, không chiếm chỗ của tên', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q.includes('max-width'),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    fetchMock.mockImplementation(serveGroup);
    open(CONV);
    const menu = await screen.findByRole('button', { name: t.chat.roomOptions });
    expect(screen.queryByRole('button', { name: t.chat.searchMessages })).toBeNull();
    expect(screen.queryByRole('button', { name: t.chat.infoPanel.toggle })).toBeNull();
    fireEvent.click(menu);
    fireEvent.click(screen.getByRole('menuitem', { name: t.chat.searchMessages }));
    expect(screen.getByPlaceholderText(t.chat.searchMessages)).toBeInTheDocument();
    fireEvent.click(menu);
    fireEvent.click(screen.getByRole('menuitem', { name: t.chat.infoPanel.toggle }));
    expect(screen.getByRole('heading', { name: t.chat.infoPanel.title })).toBeInTheDocument();
  });

  it('TC-SEC-001 id không khớp ^[a-f0-9]{24}$ → "Không tìm thấy cuộc trò chuyện", không gọi API', () => {
    open('abc');
    expect(screen.getByRole('heading', { name: t.chat.roomNotFound })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('TC-SEC-001 API 404 CONVERSATION_NOT_FOUND → RoomNotFound; 403 CONVERSATION_FORBIDDEN → "Bạn không còn là thành viên…"', async () => {
    fetchMock.mockResolvedValueOnce(errorResponse(404, 'CONVERSATION_NOT_FOUND'));
    const { unmount } = open(CONV);
    expect(await screen.findByRole('heading', { name: t.chat.roomNotFound })).toBeInTheDocument();
    unmount();
    fetchMock.mockResolvedValueOnce(errorResponse(403, 'CONVERSATION_FORBIDDEN'));
    open(CONV);
    expect(await screen.findByRole('heading', { name: t.chat.notMember })).toBeInTheDocument();
  });

  it('429 RATE_LIMITED khi tải hội thoại → báo lỗi + "Thử lại" (không báo nhầm "không tìm thấy"); thử lại → vào phòng', async () => {
    fetchMock.mockResolvedValueOnce(errorResponse(429, 'RATE_LIMITED'));
    open(CONV);
    expect(await screen.findByRole('alert')).toHaveTextContent('Bạn thao tác quá nhanh');
    expect(screen.queryByRole('heading', { name: t.chat.roomNotFound })).toBeNull();
    fetchMock.mockImplementation(serveGroup);
    fireEvent.click(screen.getByRole('button', { name: t.common.retry }));
    expect(await screen.findByRole('heading', { name: 'Dự án' })).toBeInTheDocument();
  });

  it('nhóm: header tên + "{n} thành viên"; vào room bằng conversation:join khi đã kết nối', async () => {
    fetchMock.mockImplementation(serveGroup);
    open(CONV);
    expect(await screen.findByRole('heading', { name: 'Dự án' })).toBeInTheDocument();
    expect(screen.getByText(t.chat.memberCount(3))).toBeInTheDocument();
    expect(emitMock).toHaveBeenCalledWith(EVENTS.CONVERSATION_JOIN, { conversationId: CONV });
  });

  it('EC-GROUP-007 bị xóa khi đang mở → modal "Bạn đã bị xóa khỏi nhóm {tên}" [Đóng] → /chats', async () => {
    fetchMock.mockImplementation(serveGroup);
    open(CONV);
    await screen.findByRole('heading', { name: 'Dự án' });
    act(() => {
      fake.socket.emit(EVENTS.CONVERSATION_MEMBER_REMOVED, { conversationId: CONV, userId: ME, removedBy: BOB_ID });
    });
    const dialog = screen.getByRole('dialog', { name: t.chat.removedFromGroup('Dự án') });
    fireEvent.click(screen.getByRole('button', { name: t.common.close }));
    expect(dialog).not.toBeInTheDocument();
    await waitFor(() => {
      expect(currentPath()).toBe('/chats');
    });
  });
});

describe('useConversationEvents', () => {
  function Probe() {
    useConversationEvents();
    return null;
  }

  it('member_added → tải lại hội thoại; member_removed của mình → bỏ khỏi danh sách', async () => {
    useAuthStore.setState({ user: userMe() });
    const client = new QueryClient();
    const summary: ConversationSummary = summaryOf(group);
    client.setQueryData(['conversations'], [summary]);
    client.setQueryData(['conversation', CONV], group);
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <Routes>
            <Route path="*" element={<Probe />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    act(() => {
      fake.socket.emit(EVENTS.CONVERSATION_MEMBER_ADDED, { conversationId: CONV, userIds: [BOB_ID], addedBy: ME });
    });
    expect(client.getQueryState(['conversation', CONV])?.isInvalidated).toBe(true);
    act(() => {
      fake.socket.emit(EVENTS.CONVERSATION_MEMBER_REMOVED, { conversationId: CONV, userId: ME, removedBy: BOB_ID });
    });
    await waitFor(() => {
      expect(client.getQueryData<ConversationSummary[]>(['conversations'])).toEqual([]);
    });
  });
});
