import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { vi as t } from '../../i18n/vi';
import type { Conversation } from '../../lib/api/contract';
import { useAuthStore } from '../../stores/auth.store';
import { useUiStore } from '../../stores/ui.store';
import {
  BOB,
  directConversation,
  errorResponse,
  groupConversation,
  okResponse,
  rawConversation,
  rawUserPublic,
  requestBody,
  urlOf,
  userMe,
} from '../../test/fixtures';
import { currentPath, renderPage } from '../../test/render';
import { ChatListPane } from './ChatListPane';

const ME = userMe().id;
const GROUP_ID = '6720a1b2c3d4e5f6012345aa';
const NEW_CONV = '6720a1b2c3d4e5f6012345cc';
const group: Conversation = groupConversation({ id: GROUP_ID, title: 'Nhóm HUSTALO' });

/** Phần tử GET /conversations (lastMessageId đã populate). */
const listItem = () => ({
  _id: GROUP_ID,
  type: 'GROUP',
  name: 'Nhóm HUSTALO',
  avatarUrl: null,
  createdBy: ME,
  lastMessageId: {
    _id: '6720a1b2c3d4e5f6012345bb',
    conversationId: GROUP_ID,
    senderId: ME,
    type: 'TEXT',
    content: 'Chào cả nhóm',
    createdAt: new Date().toISOString(),
    recalledAt: null,
  },
  lastMessageAt: new Date().toISOString(),
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
});

describe('ChatListPane', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let list: unknown[];
  let createDirect: () => Promise<Response>;

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    useAuthStore.setState({ accessToken: 'tok', user: userMe(), bootstrapped: true });
    useUiStore.setState({ toasts: [] });
    list = [listItem()];
    createDirect = () => Promise.resolve(okResponse(rawConversation(directConversation({ id: NEW_CONV })), 201));
    fetchMock.mockImplementation((input, init) => {
      const url = urlOf(input);
      if (url === '/api/v1/conversations') return Promise.resolve(okResponse(list));
      if (url === `/api/v1/conversations/${GROUP_ID}`) return Promise.resolve(okResponse(rawConversation(group)));
      if (url.startsWith('/api/v1/users?keyword=')) return Promise.resolve(okResponse([rawUserPublic(BOB)]));
      if (url === '/api/v1/conversations/direct' && init?.method === 'POST') return createDirect();
      return Promise.resolve(okResponse([]));
    });
  });
  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });

  it('dòng: tên nhóm, preview "Bạn: …", aria-label đầy đủ, link /chats/:id', async () => {
    renderPage(<ChatListPane />, { path: '/chats' });
    // Lần render đầu của file nạp module + fetch giả: dành 5 s khi cả bộ test chạy song song.
    const link = await screen.findByRole('link', { name: 'Nhóm HUSTALO, Bạn: Chào cả nhóm' }, { timeout: 5000 });
    expect(link).toHaveAttribute('href', `/chats/${GROUP_ID}`);
    expect(within(link).getByText('Bạn: Chào cả nhóm')).toBeInTheDocument();
  });

  it('trống → "Chưa có cuộc trò chuyện nào" + "Bắt đầu trò chuyện" mở NewChatDialog', async () => {
    list = [];
    renderPage(<ChatListPane />, { path: '/chats' });
    fireEvent.click(await screen.findByRole('button', { name: t.conversations.startChat }));
    expect(screen.getByRole('dialog', { name: t.conversations.newChat })).toBeInTheDocument();
  });

  it('lỗi tải → "Không tải được danh sách trò chuyện" + "Thử lại"', async () => {
    fetchMock.mockImplementationOnce(() => Promise.resolve(errorResponse(500, 'INTERNAL_SERVER_ERROR')));
    renderPage(<ChatListPane />, { path: '/chats' });
    expect(await screen.findByText(t.conversations.loadError)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: t.common.retry }));
    expect(await screen.findByRole('link', { name: /Nhóm HUSTALO/ })).toBeInTheDocument();
  });

  it('tìm ≥ 2 ký tự → nhóm "Cuộc trò chuyện" (lọc bỏ dấu) và "Người dùng" (GET /users?keyword=); chọn người → POST /conversations/direct → /chats/:id', async () => {
    renderPage(<ChatListPane />, { path: '/chats' });
    await screen.findByRole('link', { name: /Nhóm HUSTALO/ });
    fireEvent.change(screen.getByLabelText(t.conversations.search), { target: { value: 'nhom' } });
    const convs = await screen.findByRole('region', { name: t.conversations.sectionConversations });
    expect(within(convs).getByText('Nhóm HUSTALO')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(t.conversations.search), { target: { value: 'bob' } });
    const usersSection = await screen.findByRole('region', { name: t.conversations.sectionUsers });
    fireEvent.click(within(usersSection).getByRole('button', { name: new RegExp(BOB.displayName) }));
    await waitFor(() => {
      expect(currentPath()).toBe(`/chats/${NEW_CONV}`);
    });
    const i = fetchMock.mock.calls.findIndex(([, init]) => init?.method === 'POST');
    expect(requestBody(fetchMock, i)).toEqual({ userId: BOB.id });
  });

  it('Esc trong ô tìm kiếm xóa nội dung', () => {
    renderPage(<ChatListPane />, { path: '/chats' });
    const input = screen.getByLabelText(t.conversations.search);
    fireEvent.change(input, { target: { value: 'bob' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(input).toHaveValue('');
  });

  it('tạo DIRECT lỗi (USER_NOT_FOUND) → toast lỗi theo mã, không điều hướng', async () => {
    createDirect = () => Promise.resolve(errorResponse(404, 'USER_NOT_FOUND'));
    renderPage(<ChatListPane />, { path: '/chats' });
    fireEvent.change(screen.getByLabelText(t.conversations.search), { target: { value: 'bob' } });
    const usersSection = await screen.findByRole('region', { name: t.conversations.sectionUsers });
    fireEvent.click(within(usersSection).getByRole('button', { name: new RegExp(BOB.displayName) }));
    await waitFor(() => {
      expect(useUiStore.getState().toasts[0]?.tone).toBe('error');
    });
    expect(currentPath()).toBeNull();
  });
});
