import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { errorMessage } from '../../i18n/errors';
import { vi as t } from '../../i18n/vi';
import { GROUP_MAX_OTHER_MEMBERS, type Conversation } from '../../lib/api/contract';
import { useAuthStore } from '../../stores/auth.store';
import { useUiStore } from '../../stores/ui.store';
import {
  ALICE,
  BOB,
  CAROL,
  CONV_ID as CONV,
  ME_ID as ME,
  errorResponse,
  groupConversation,
  member,
  okResponse,
  rawConversation,
  rawUserPublic,
  requestBody,
  urlOf,
  userMe,
} from '../../test/fixtures';
import { currentPath, renderPage } from '../../test/render';
import { RoomMenu } from '../chat/RoomMenu';
import { CreateGroupDialog, groupTitleValid } from './CreateGroupDialog';
import { canRemove } from './MemberRow';

const asOwner = (): Conversation => groupConversation({ title: 'Dự án' });
const asMember = (): Conversation =>
  groupConversation({
    title: 'Dự án',
    createdBy: BOB.id,
    members: [member(ALICE), member(BOB, { role: 'OWNER' }), member(CAROL)],
  });

describe('quyền thành viên (conversation.service.ts: chỉ OWNER thêm/xóa/đổi tên)', () => {
  it('OWNER xóa được thành viên khác, không tự xóa mình; MEMBER không xóa được ai', () => {
    expect(canRemove(true, member(BOB), ME)).toBe(true);
    expect(canRemove(true, member(ALICE, { role: 'OWNER' }), ME)).toBe(false);
    expect(canRemove(false, member(BOB), ME)).toBe(false);
  });

  it('tên nhóm 1–100 ký tự sau trim', () => {
    expect(groupTitleValid('  ')).toBe(false);
    expect(groupTitleValid('Dự án')).toBe(true);
    expect(groupTitleValid('a'.repeat(101))).toBe(false);
  });
});

describe('CreateGroupDialog', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let create: () => Promise<Response>;
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    useAuthStore.setState({ accessToken: 'tok', user: userMe(), bootstrapped: true });
    useUiStore.setState({ toasts: [] });
    create = () => Promise.resolve(okResponse(rawConversation(asOwner()), 201));
    fetchMock.mockImplementation((input, init) => {
      if (urlOf(input).startsWith('/api/v1/users?keyword=')) {
        return Promise.resolve(okResponse([rawUserPublic(BOB), rawUserPublic(CAROL)]));
      }
      if (urlOf(input) === '/api/v1/conversations/group' && init?.method === 'POST') return create();
      return Promise.resolve(okResponse([]));
    });
  });
  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });

  async function fillAndPick(n: number) {
    fireEvent.change(screen.getByLabelText(t.groups.title), { target: { value: ' Dự án ' } });
    fireEvent.change(screen.getByPlaceholderText(t.groups.searchUsers), { target: { value: 'ca' } });
    const boxes = await screen.findAllByRole('checkbox');
    for (const box of boxes.slice(0, n)) fireEvent.click(box);
    expect(screen.getByText(t.groups.selected(n, GROUP_MAX_OTHER_MEMBERS))).toBeInTheDocument();
  }

  it('cần ít nhất 2 người khác: chọn 1 → nút Tạo disabled + gợi ý', async () => {
    renderPage(<CreateGroupDialog onClose={() => undefined} />, { path: '/chats' });
    await fillAndPick(1);
    expect(screen.getByText(t.groups.minMembers)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.groups.create })).toBeDisabled();
  });

  it('thành công → POST /conversations/group {name đã trim, memberIds} → điều hướng tới nhóm mới', async () => {
    renderPage(<CreateGroupDialog onClose={() => undefined} />, { path: '/chats' });
    await fillAndPick(2);
    fireEvent.click(screen.getByRole('button', { name: t.groups.create }));
    await waitFor(() => {
      expect(currentPath()).toBe(`/chats/${CONV}`);
    });
    const i = fetchMock.mock.calls.findIndex(([, init]) => init?.method === 'POST');
    expect(requestBody(fetchMock, i)).toEqual({ name: 'Dự án', memberIds: [BOB.id, CAROL.id] });
  });

  it('server trả INVALID_MEMBERS → lỗi trong dialog, không điều hướng', async () => {
    create = () => Promise.resolve(errorResponse(400, 'INVALID_MEMBERS'));
    renderPage(<CreateGroupDialog onClose={() => undefined} />, { path: '/chats' });
    await fillAndPick(2);
    fireEvent.click(screen.getByRole('button', { name: t.groups.create }));
    expect(await screen.findByRole('alert')).toHaveTextContent(errorMessage('INVALID_MEMBERS'));
    expect(currentPath()).toBeNull();
  });
});

describe('RoomMenu nhóm', () => {
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    useAuthStore.setState({ accessToken: 'tok', user: userMe(), bootstrapped: true });
    useUiStore.setState({ toasts: [] });
    fetchMock.mockImplementation((_input, init) =>
      Promise.resolve(init?.method === 'DELETE' ? okResponse(undefined) : okResponse(rawConversation(asOwner()))),
    );
  });
  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });

  const openMenu = () => {
    fireEvent.click(screen.getByRole('button', { name: t.chat.roomOptions }));
    return screen.getByRole('menu');
  };

  it('MEMBER: chỉ "Xem thành viên", không có "Đổi tên nhóm"; danh sách không có menu xóa', () => {
    renderPage(<RoomMenu conversation={asMember()} />, { path: '/chats/:id', at: `/chats/${CONV}` });
    const menu = openMenu();
    expect(within(menu).queryByRole('menuitem', { name: t.groups.rename })).toBeNull();
    fireEvent.click(within(menu).getByRole('menuitem', { name: t.groups.viewMembers }));
    const dialog = screen.getByRole('dialog', { name: t.groups.members(3) });
    expect(within(dialog).getByText(`Alice ${t.groups.you}`)).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: t.groups.memberActions('Bob') })).toBeNull();
    expect(within(dialog).queryByRole('button', { name: t.groups.addMembers })).toBeNull();
  });

  it('OWNER: "Quản lý thành viên" → "Xóa khỏi nhóm" cần xác nhận → DELETE /conversations/:id/members/:userId', async () => {
    renderPage(<RoomMenu conversation={asOwner()} />, { path: '/chats/:id', at: `/chats/${CONV}` });
    expect(within(openMenu()).getByRole('menuitem', { name: t.groups.rename })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitem', { name: t.groups.manageMembers }));
    const dialog = screen.getByRole('dialog', { name: t.groups.members(3) });
    expect(within(dialog).getAllByText(new RegExp(t.groups.roles.OWNER)).length).toBeGreaterThan(0);
    fireEvent.click(within(dialog).getByRole('button', { name: t.groups.memberActions('Bob') }));
    fireEvent.click(screen.getByRole('menuitem', { name: t.groups.removeMember }));
    const confirm = screen.getByRole('dialog', { name: t.groups.confirmRemove('Bob') });
    fireEvent.click(within(confirm).getByRole('button', { name: t.groups.remove }));
    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(
          ([u, init]) => init?.method === 'DELETE' && urlOf(u) === `/api/v1/conversations/${CONV}/members/${BOB.id}`,
        ),
      ).toBe(true);
    });
  });

  it('OWNER đổi tên → PATCH /conversations/:id {name}', async () => {
    renderPage(<RoomMenu conversation={asOwner()} />, { path: '/chats/:id', at: `/chats/${CONV}` });
    fireEvent.click(within(openMenu()).getByRole('menuitem', { name: t.groups.rename }));
    const dialog = screen.getByRole('dialog', { name: t.groups.rename });
    const input = within(dialog).getByRole('textbox');
    fireEvent.change(input, { target: { value: 'Tên mới' } });
    fireEvent.click(within(dialog).getByRole('button', { name: t.common.save }));
    await waitFor(() => {
      const i = fetchMock.mock.calls.findIndex(([, init]) => init?.method === 'PATCH');
      expect(i).toBeGreaterThanOrEqual(0);
      expect(urlOf(fetchMock.mock.calls[i]?.[0])).toBe(`/api/v1/conversations/${CONV}`);
      expect(requestBody(fetchMock, i)).toEqual({ name: 'Tên mới' });
    });
  });
});
