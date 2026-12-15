import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { vi as t } from '../../i18n/vi';
import { EVENTS, TYPING_CLIENT_THROTTLE_MS } from '../../lib/api/contract';
import { useAuthStore } from '../../stores/auth.store';
import { usePresenceStore } from '../../stores/presence.store';
import { useSocketStore } from '../../stores/socket.store';
import { useTypingStore } from '../../stores/typing.store';
import {
  BOB_ID as BOB,
  CONV_ID as CONV,
  directConversation,
  message,
  okResponse,
  rawConversation,
  rawMessage,
  urlOf,
  userMe,
} from '../../test/fixtures';
import type { FakeSocket } from '../../test/fake-socket';
import { renderPage } from '../../test/render';

const fake = vi.hoisted(() => ({ socket: null as unknown as FakeSocket }));
vi.mock('../../lib/socket/socket', async () => {
  const { FakeSocket: Fake } = await import('../../test/fake-socket');
  fake.socket = new Fake();
  return { socket: fake.socket, bindConnectionState: () => () => undefined };
});
type Ack = { ok: boolean; data?: unknown; error?: { code: string; message: string } };
const emitMock = vi.hoisted(() => vi.fn<(event: string, payload: unknown) => Promise<Ack>>());
const fireMock = vi.hoisted(() => vi.fn<(event: string, payload: unknown) => void>());
vi.mock('../../lib/socket/emit', () => ({ emitWithAck: emitMock, emitFireAndForget: fireMock }));

const { ChatRoomPane } = await import('../chat/ChatRoomPane');
const { useChatRuntime } = await import('../chat/useChatRuntime');

const conv = directConversation();

function Room() {
  useChatRuntime();
  return <ChatRoomPane />;
}

describe('presence và typing trong phòng chat', () => {
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => {
    fetchMock.mockImplementation((input) =>
      Promise.resolve(
        urlOf(input).includes('/messages')
          ? okResponse({ items: [], meta: { hasMore: false, nextCursor: null } })
          : urlOf(input).endsWith(`/conversations/${CONV}`)
            ? okResponse(rawConversation(conv))
            : okResponse([]),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('indexedDB', undefined);
    useAuthStore.setState({ accessToken: 'tok', user: userMe(), bootstrapped: true });
    useSocketStore.setState({ connectionState: 'connected' });
    usePresenceStore.getState().reset();
    useTypingStore.getState().reset();
    fake.socket.connected = true;
    fireMock.mockReset();
    emitMock.mockReset();
    emitMock.mockImplementation((event) =>
      Promise.resolve(
        event === EVENTS.MESSAGE_SEND
          ? { ok: false, error: { code: 'RATE_LIMITED', message: '' } } // giữ trong outbox
          : { ok: true },
      ),
    );
  });
  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  const open = () => renderPage(<Room />, { path: '/chats/:conversationId', at: `/chats/${CONV}` });
  const header = () => screen.getByRole('banner');

  it('presence:list có peer → "Đang hoạt động"; presence:offline + lastSeenAt → "Truy cập {n} phút trước"', async () => {
    open();
    await screen.findByRole('heading', { name: 'Bob' });
    act(() => {
      fake.socket.emit(EVENTS.PRESENCE_LIST, { onlineUserIds: [BOB] });
    });
    expect(screen.getByRole('img', { name: t.presence.online })).toBeInTheDocument();
    expect(header()).toHaveTextContent(t.presence.online);
    act(() => {
      fake.socket.emit(EVENTS.PRESENCE_OFFLINE, {
        userId: BOB,
        lastSeenAt: new Date(Date.now() - 5 * 60_000).toISOString(),
      });
    });
    expect(screen.queryByRole('img', { name: t.presence.online })).toBeNull();
    expect(header()).toHaveTextContent('Truy cập 5 phút trước');
    act(() => {
      fake.socket.emit(EVENTS.PRESENCE_ONLINE, { userId: BOB });
    });
    expect(header()).toHaveTextContent(t.presence.online);
  });

  it('chưa nhận presence:list (mới kết nối / vừa mất kết nối) → không chấm online, không dòng lastSeen', async () => {
    open();
    await screen.findByRole('heading', { name: 'Bob' });
    expect(screen.queryByRole('img', { name: t.presence.online })).toBeNull();
    expect(header()).not.toHaveTextContent(t.presence.online);
  });

  it('typing:start → "đang soạn tin…"; tin mới từ người đó → ẩn ngay', async () => {
    open();
    await screen.findByRole('heading', { name: 'Bob' });
    act(() => {
      fake.socket.emit(EVENTS.TYPING_START, { conversationId: CONV, userId: BOB });
    });
    expect(screen.getByText(t.typing.direct)).toBeInTheDocument();
    const m = message('6720a1b2c3d4e5f601234699', {
      senderId: BOB,
      sender: { id: BOB, displayName: 'Bob', avatarUrl: null },
      content: 'xong',
      createdAt: new Date().toISOString(),
    });
    act(() => {
      fake.socket.emit(EVENTS.MESSAGE_NEW, rawMessage(m));
    });
    expect(screen.queryByText(t.typing.direct)).toBeNull();
  });

  it('typing:stop → ẩn', async () => {
    open();
    await screen.findByRole('heading', { name: 'Bob' });
    act(() => {
      fake.socket.emit(EVENTS.TYPING_START, { conversationId: CONV, userId: BOB });
    });
    act(() => {
      fake.socket.emit(EVENTS.TYPING_STOP, { conversationId: CONV, userId: BOB });
    });
    expect(screen.queryByText(t.typing.direct)).toBeNull();
  });

  it(`gõ liên tục 10 s → typing:start theo throttle ${TYPING_CLIENT_THROTTLE_MS} ms; gửi tin → typing:stop`, async () => {
    open();
    const box = await screen.findByRole('textbox', { name: t.chat.composerLabel });
    vi.useFakeTimers({ toFake: ['Date'] });
    for (let ms = 0; ms <= 10_000; ms += 500) {
      vi.setSystemTime(new Date(1_700_000_000_000 + ms));
      fireEvent.change(box, { target: { value: `chữ ${String(ms)}` } });
    }
    const starts = fireMock.mock.calls.filter(([e]) => e === EVENTS.TYPING_START);
    expect(starts.length).toBe(Math.floor(10_000 / TYPING_CLIENT_THROTTLE_MS) + 1);
    expect(starts[0]).toEqual([EVENTS.TYPING_START, { conversationId: CONV }]);
    vi.useRealTimers();
    fireEvent.keyDown(box, { key: 'Enter' });
    await waitFor(() => {
      expect(fireMock).toHaveBeenCalledWith(EVENTS.TYPING_STOP, { conversationId: CONV });
    });
  });

  it('xóa hết nội dung hoặc blur → typing:stop', async () => {
    open();
    const box = await screen.findByRole('textbox', { name: t.chat.composerLabel });
    fireEvent.change(box, { target: { value: 'a' } });
    fireEvent.change(box, { target: { value: '' } });
    expect(fireMock.mock.calls.filter(([e]) => e === EVENTS.TYPING_STOP)).toHaveLength(1);
    fireEvent.change(box, { target: { value: 'b' } });
    fireEvent.blur(box);
    expect(fireMock.mock.calls.filter(([e]) => e === EVENTS.TYPING_STOP)).toHaveLength(2);
  });
});
