import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { errorMessage } from '../../i18n/errors';
import { vi as t } from '../../i18n/vi';
import { EVENTS, MESSAGE_MAX_LENGTH, type Conversation, type Message } from '../../lib/api/contract';
import { useAuthStore } from '../../stores/auth.store';
import { useOutboxStore } from '../../stores/outbox.store';
import { useSocketStore } from '../../stores/socket.store';
import { useUiStore } from '../../stores/ui.store';
import {
  BOB_ID as BOB,
  CONV_ID as CONV,
  ME_ID as ME,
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

const { ChatRoomPane } = await import('./ChatRoomPane');
const { useChatRuntime } = await import('./useChatRuntime');

let seq = 0;
function msg(senderId: string, over: Partial<Message> = {}): Message {
  seq += 1;
  return message(`6720a1b2c3d4e5f6012346${String(seq).padStart(2, '0')}`, {
    senderId,
    sender: { id: senderId, displayName: senderId === ME ? 'Alice' : 'Bob', avatarUrl: null },
    content: 'xin chào',
    createdAt: new Date(Date.now() - 60_000 + seq * 1000).toISOString(),
    ...over,
  });
}

function Room() {
  useChatRuntime();
  return <ChatRoomPane />;
}

describe('Phòng chat', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let conv: Conversation;
  let history: Message[];
  let focusSpy: { mockRestore: () => void };

  beforeEach(() => {
    conv = directConversation();
    history = [];
    fetchMock.mockImplementation((input) => {
      const url = urlOf(input);
      if (url.includes(`/conversations/${CONV}/messages`)) {
        // server trả mới → cũ
        return Promise.resolve(
          okResponse({ items: [...history].reverse().map(rawMessage), meta: { hasMore: false, nextCursor: null } }),
        );
      }
      if (url.endsWith(`/conversations/${CONV}`)) return Promise.resolve(okResponse(rawConversation(conv)));
      return Promise.resolve(okResponse([]));
    });
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('indexedDB', undefined); // outbox trong RAM, mỗi test một bản mới
    focusSpy = vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    useAuthStore.setState({ accessToken: 'tok', user: userMe(), bootstrapped: true });
    useSocketStore.setState({ connectionState: 'connected' });
    useUiStore.setState({ toasts: [] });
    fake.socket.connected = true;
    fireMock.mockReset();
    emitMock.mockReset();
    emitMock.mockImplementation((event, payload) => {
      if (event === EVENTS.MESSAGE_SEND) {
        const p = payload as { clientMessageId: string; content: string };
        const m = msg(ME, { clientMessageId: p.clientMessageId, content: p.content });
        return Promise.resolve({ ok: true, data: rawMessage(m) });
      }
      return Promise.resolve({ ok: true });
    });
  });
  afterEach(() => {
    focusSpy.mockRestore();
    fetchMock.mockReset();
    vi.unstubAllGlobals();
    useOutboxStore.setState({ items: [] });
  });

  const open = () => renderPage(<Room />, { path: '/chats/:conversationId', at: `/chats/${CONV}` });
  const composer = () => screen.findByRole('textbox', { name: t.chat.composerLabel });

  it('mở phòng → conversation:join (ack); GET lịch sử ?limit=', async () => {
    open();
    await composer();
    expect(emitMock).toHaveBeenCalledWith(EVENTS.CONVERSATION_JOIN, { conversationId: CONV });
    expect(fetchMock.mock.calls.some(([i]) => urlOf(i).includes(`/conversations/${CONV}/messages?limit=`))).toBe(true);
  });

  it('TC-AC-001 Enter gửi qua outbox → message:send {clientMessageId, conversationId, type TEXT, content}; ACK → ✓ "Đã gửi"', async () => {
    open();
    const box = await composer();
    fireEvent.change(box, { target: { value: '  Chào Bob  ' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    await waitFor(() => {
      expect(emitMock).toHaveBeenCalledWith(
        EVENTS.MESSAGE_SEND,
        expect.objectContaining({ type: 'TEXT', conversationId: CONV, content: 'Chào Bob' }),
      );
    });
    const sent = emitMock.mock.calls.find(([e]) => e === EVENTS.MESSAGE_SEND)?.[1] as { clientMessageId: string };
    expect(sent.clientMessageId).toMatch(/^[0-9a-f-]{36}$/);
    const log = screen.getByRole('log', { name: t.chat.messagesLog });
    expect(await within(log).findByText('Chào Bob')).toBeInTheDocument();
    expect(within(log).getByRole('img', { name: t.chat.status.SENT })).toBeInTheDocument();
    expect(box).toHaveValue('');
  });

  it('Shift+Enter và IME composition không gửi; nội dung rỗng → nút Gửi disabled', async () => {
    open();
    const box = await composer();
    expect(screen.getByRole('button', { name: t.chat.send })).toBeDisabled();
    fireEvent.change(box, { target: { value: 'a' } });
    fireEvent.keyDown(box, { key: 'Enter', shiftKey: true });
    fireEvent.keyDown(box, { key: 'Enter', isComposing: true });
    expect(emitMock).not.toHaveBeenCalledWith(EVENTS.MESSAGE_SEND, expect.anything());
    fireEvent.change(box, { target: { value: '   \n ' } });
    expect(screen.getByRole('button', { name: t.chat.send })).toBeDisabled();
  });

  it(`bộ đếm khi còn ≤ 200 ký tự; > ${MESSAGE_MAX_LENGTH} → màu danger, nút Gửi disabled`, async () => {
    open();
    const box = await composer();
    fireEvent.change(box, { target: { value: 'x'.repeat(MESSAGE_MAX_LENGTH - 100) } });
    expect(screen.getByText(`${MESSAGE_MAX_LENGTH - 100}/${MESSAGE_MAX_LENGTH}`)).toBeInTheDocument();
    fireEvent.change(box, { target: { value: 'x'.repeat(MESSAGE_MAX_LENGTH + 1) } });
    expect(screen.getByText(`${MESSAGE_MAX_LENGTH + 1}/${MESSAGE_MAX_LENGTH}`)).toHaveClass('text-danger');
    expect(screen.getByRole('button', { name: t.chat.send })).toBeDisabled();
  });

  it('nội dung XSS hiển thị nguyên văn (React escape), thu hồi → "Tin nhắn đã bị thu hồi"', async () => {
    history = [
      msg(BOB, { content: '<img src=x onerror=alert(1)>' }),
      msg(BOB, { content: '', recalledAt: new Date().toISOString() }),
    ];
    open();
    expect(await screen.findByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
    expect(document.querySelector('img[src="x"]')).toBeNull();
    expect(screen.getByText(t.chat.revoked)).toBeInTheDocument();
    expect(screen.getByText(t.chat.startOfConversation)).toBeInTheDocument();
  });

  it('message:new từ người khác → hiện bubble, gửi message:delivered và message:seen (tab hiển thị)', async () => {
    open();
    await composer();
    const m = msg(BOB, { content: 'Mai đi cafe không?' });
    act(() => {
      fake.socket.emit(EVENTS.MESSAGE_NEW, rawMessage(m));
      fake.socket.emit(EVENTS.MESSAGE_NEW, rawMessage(m)); // trùng id → một bubble
    });
    expect(await screen.findAllByText('Mai đi cafe không?')).toHaveLength(1);
    await waitFor(() => {
      expect(emitMock).toHaveBeenCalledWith(EVENTS.MESSAGE_SEEN, { conversationId: CONV, messageId: m.id });
    });
    expect(fireMock).toHaveBeenCalledWith(EVENTS.MESSAGE_DELIVERED, { conversationId: CONV, messageId: m.id });
    expect(useUiStore.getState().live.polite).toBe(t.chat.liveNewHere('Bob', 'Mai đi cafe không?'));
  });

  it('tab ẩn → chỉ message:delivered, chưa message:seen; tab hiện lại → message:seen', async () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    open();
    await composer();
    const m = msg(BOB, { content: 'tab ẩn' });
    act(() => {
      fake.socket.emit(EVENTS.MESSAGE_NEW, rawMessage(m));
    });
    await screen.findByText('tab ẩn');
    expect(fireMock).toHaveBeenCalledWith(EVENTS.MESSAGE_DELIVERED, { conversationId: CONV, messageId: m.id });
    expect(emitMock).not.toHaveBeenCalledWith(EVENTS.MESSAGE_SEEN, expect.anything());
    visibility.mockReturnValue('visible');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => {
      expect(emitMock).toHaveBeenCalledWith(EVENTS.MESSAGE_SEEN, { conversationId: CONV, messageId: m.id });
    });
    visibility.mockRestore();
  });

  it('message:delivered rồi message:seen của người kia → ✓✓ "Đã nhận" rồi "Đã xem"', async () => {
    const mine = msg(ME, { content: 'tin của tôi' });
    history = [mine];
    open();
    await screen.findByText('tin của tôi');
    act(() => {
      fake.socket.emit(EVENTS.MESSAGE_DELIVERED, { conversationId: CONV, messageId: mine.id, userId: BOB });
    });
    expect(await screen.findByRole('img', { name: t.chat.status.DELIVERED })).toBeInTheDocument();
    act(() => {
      fake.socket.emit(EVENTS.MESSAGE_SEEN, { conversationId: CONV, messageId: mine.id, userId: BOB });
    });
    expect(await screen.findByRole('img', { name: t.chat.status.READ })).toBeInTheDocument();
  });

  it('message:updated / message:recalled cập nhật bubble tại chỗ', async () => {
    const m = msg(BOB, { content: 'bản cũ' });
    history = [m];
    open();
    await screen.findByText('bản cũ');
    act(() => {
      fake.socket.emit(EVENTS.MESSAGE_UPDATED, {
        ...rawMessage({ ...m, content: 'bản mới', editedAt: new Date().toISOString() }),
        senderId: BOB,
      });
    });
    expect(await screen.findByText('bản mới')).toBeInTheDocument();
    act(() => {
      fake.socket.emit(EVENTS.MESSAGE_RECALLED, {
        ...rawMessage({ ...m, content: '', recalledAt: new Date().toISOString() }),
        senderId: BOB,
      });
    });
    expect(await screen.findByText(t.chat.revoked)).toBeInTheDocument();
  });

  it('ACK USER_BLOCKED → báo lý do, không tự gửi lại; "Thử lại" (sau khi bỏ chặn) gửi được', async () => {
    let blocked = true;
    emitMock.mockImplementation((event) =>
      Promise.resolve(
        event === EVENTS.MESSAGE_SEND && blocked
          ? { ok: false, error: { code: 'USER_BLOCKED', message: '' } }
          : { ok: true },
      ),
    );
    open();
    const box = await composer();
    fireEvent.change(box, { target: { value: 'hello' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(await screen.findByText(errorMessage('USER_BLOCKED'))).toBeInTheDocument();
    const sends = () => emitMock.mock.calls.filter(([e]) => e === EVENTS.MESSAGE_SEND).length;
    expect(sends()).toBe(1);
    blocked = false;
    fireEvent.click(screen.getByRole('button', { name: t.chat.retry }));
    await waitFor(() => {
      expect(sends()).toBe(2);
    });
    expect(screen.queryByText(errorMessage('USER_BLOCKED'))).toBeNull();
  });

  it('ACK CONVERSATION_FORBIDDEN → FAILED chỉ có "Xóa"; ACK RATE_LIMITED → vẫn chờ gửi lại', async () => {
    emitMock.mockImplementation((event) =>
      Promise.resolve(
        event === EVENTS.MESSAGE_SEND
          ? { ok: false, error: { code: 'CONVERSATION_FORBIDDEN', message: '' } }
          : { ok: true },
      ),
    );
    open();
    const box = await composer();
    fireEvent.change(box, { target: { value: 'hello' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(await screen.findByRole('button', { name: t.chat.remove })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.chat.retry })).toBeNull();

    emitMock.mockImplementation((event) =>
      Promise.resolve(
        event === EVENTS.MESSAGE_SEND ? { ok: false, error: { code: 'RATE_LIMITED', message: '' } } : { ok: true },
      ),
    );
    fireEvent.change(box, { target: { value: 'lần hai' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(await screen.findByRole('img', { name: t.chat.status.PENDING })).toBeInTheDocument();
  });

  it('phòng trống DIRECT → "Hãy gửi lời chào đến {tên}"', async () => {
    open();
    expect(await screen.findByText(t.chat.sayHello('Bob'))).toBeInTheDocument();
  });
});
