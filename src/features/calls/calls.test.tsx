// Unit UI cuộc gọi (ui_ux_spec.md §3.2 tab Cuộc gọi, §3.3 nút gọi, §3.5–3.7, §4.3, §4.4). Controller giả: kiểm màn
// hình đọc S.call đúng và gọi đúng hành động; logic điều phối nằm ở call-controller.test.ts.
import type { Conversation } from '../../lib/api/contract';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../../stores/auth.store';
import { useCallStore, type ActiveCall } from '../../stores/call.store';
import { BOB as BOB_USER, directConversation, okResponse, rawUserPublic, urlOf, userMe } from '../../test/fixtures';
import { renderPage } from '../../test/render';

vi.mock('../../lib/socket/socket', async () => {
  const { FakeSocket } = await import('../../test/fake-socket');
  return { socket: new FakeSocket(), bindConnectionState: () => () => undefined };
});
vi.mock('../../lib/socket/emit', () => ({
  emitWithAck: vi.fn(() => Promise.resolve({ ok: true, data: {} })),
  emitFireAndForget: vi.fn(),
}));
const support = vi.hoisted(() => {
  const holder: { value: { ok: true } | { ok: false; reason: 'INSECURE_CONTEXT' | 'UNSUPPORTED' } } = {
    value: { ok: true },
  };
  return holder;
});
vi.mock('../../lib/webrtc/support', () => ({ callSupport: () => support.value }));

const { CallOverlay } = await import('./CallOverlay');
const { IncomingCallScreen } = await import('./IncomingCallScreen');
const { RemoteAudio } = await import('./RemoteAudio');
const { RemoteVideo } = await import('./RemoteVideo');
const { CallHistoryList } = await import('./CallHistoryList');
const { ChatHeader } = await import('../chat/ChatHeader');
const { setCallControllerForTest } = await import('./useCallController');
const { formatCallClock } = await import('../../lib/time/format');
const { useUiStore } = await import('../../stores/ui.store');

const ME = userMe().id;
const BOB = { id: '6720a1b2c3d4e5f601234562', displayName: 'Bob', avatarUrl: null };
const CALL = '6720d1b2c3d4e5f601234701';
const CONV = '6720b1b2c3d4e5f601234501';

const actions = {
  startCall: vi.fn(() => Promise.resolve()),
  answer: vi.fn(() => Promise.resolve()),
  reject: vi.fn(() => Promise.resolve()),
  hangup: vi.fn(),
  toggleMic: vi.fn(),
  toggleCam: vi.fn(),
  dismiss: vi.fn(),
  retry: vi.fn(() => Promise.resolve()),
  callAgain: vi.fn(() => Promise.resolve()),
  switchCamera: vi.fn(() => Promise.resolve()),
  toggleScreenShare: vi.fn(() => Promise.resolve()),
  setSpeaker: vi.fn(),
};

const active = (over: Partial<ActiveCall> = {}): ActiveCall => ({
  callId: CALL,
  conversationId: CONV,
  callType: 'VIDEO',
  role: 'caller',
  peer: BOB,
  status: 'RINGING',
  connectedAt: null,
  ...over,
});

const track = (kind: 'audio' | 'video', muted = false) => {
  const listeners: Record<string, (() => void)[]> = {};
  return {
    kind,
    muted,
    addEventListener: (ev: string, fn: () => void) => (listeners[ev] = [...(listeners[ev] ?? []), fn]),
    removeEventListener: (ev: string, fn: () => void) =>
      (listeners[ev] = (listeners[ev] ?? []).filter((f) => f !== fn)),
    fire(ev: string) {
      this.muted = ev === 'mute';
      for (const f of listeners[ev] ?? []) f();
    },
  };
};
const stream = (...tracks: ReturnType<typeof track>[]) =>
  ({
    getTracks: () => tracks,
    getVideoTracks: () => tracks.filter((x) => x.kind === 'video'),
    getAudioTracks: () => tracks.filter((x) => x.kind === 'audio'),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }) as unknown as MediaStream;

beforeEach(() => {
  useCallStore.getState().reset();
  for (const f of Object.values(actions)) f.mockClear();
  setCallControllerForTest(actions);
  support.value = { ok: true };
  useAuthStore.setState({ user: userMe(), accessToken: 'tok' });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('IncomingCallScreen (§3.5)', () => {
  it('cuộc gọi video đến: alertdialog có tên + "Cuộc gọi video đến"; Trả lời / Trả lời bằng âm thanh / Từ chối gọi đúng hành động', () => {
    useCallStore.getState().patch({
      incoming: {
        callId: CALL,
        conversationId: CONV,
        callType: 'VIDEO',
        caller: BOB,
        ringExpiresAt: '2099-01-01T00:00:00.000Z',
      },
    });
    render(<IncomingCallScreen />);
    const dlg = screen.getByRole('alertdialog');
    expect(dlg).toHaveTextContent('Bob');
    expect(dlg).toHaveTextContent('Cuộc gọi video đến');
    fireEvent.click(screen.getByRole('button', { name: 'Trả lời cuộc gọi từ Bob' }));
    expect(actions.answer).toHaveBeenCalledWith({ audioOnly: false });
    fireEvent.click(screen.getByRole('button', { name: 'Trả lời chỉ bằng âm thanh' }));
    expect(actions.answer).toHaveBeenCalledWith({ audioOnly: true });
    fireEvent.click(screen.getByRole('button', { name: 'Từ chối cuộc gọi từ Bob' }));
    expect(actions.reject).toHaveBeenCalled();
  });

  it('cuộc gọi thoại: không có "Trả lời bằng âm thanh"; đang chuẩn bị media → "Đang chuẩn bị micro/camera…"', () => {
    useCallStore.getState().patch({
      incoming: {
        callId: CALL,
        conversationId: CONV,
        callType: 'AUDIO',
        caller: BOB,
        ringExpiresAt: '2099-01-01T00:00:00.000Z',
      },
      localPhase: 'PREPARING_MEDIA',
    });
    render(<IncomingCallScreen />);
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Cuộc gọi thoại đến');
    expect(screen.queryByRole('button', { name: 'Trả lời chỉ bằng âm thanh' })).toBeNull();
    expect(screen.getByText('Đang chuẩn bị micro/camera…')).toBeInTheDocument();
  });

  it('TC-CALL-MEDIA-003 callee bị từ chối quyền → panel "HUSTALO cần quyền…" + "Hướng dẫn cấp quyền", "Đóng"', () => {
    useCallStore.getState().patch({
      incoming: {
        callId: CALL,
        conversationId: CONV,
        callType: 'VIDEO',
        caller: BOB,
        ringExpiresAt: '2099-01-01T00:00:00.000Z',
      },
      mediaError: 'PERMISSION_DENIED',
    });
    render(<IncomingCallScreen />);
    expect(
      screen.getByText('HUSTALO cần quyền dùng micro/camera. Hãy cấp quyền trong cài đặt trình duyệt.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hướng dẫn cấp quyền' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }));
    expect(actions.dismiss).toHaveBeenCalled();
  });
});

describe('CallOverlay — gọi đi (§3.6)', () => {
  it('TC-CALL-MEDIA-004 PREPARING_MEDIA: "Đang chuẩn bị…", quá 3 s "Đang chờ cấp quyền…"; nút "Hủy cuộc gọi" luôn bấm được', () => {
    useCallStore.getState().patch({ call: active({ callId: null, status: null }), localPhase: 'PREPARING_MEDIA' });
    const { rerender } = render(<CallOverlay />);
    expect(screen.getByText('Đang chuẩn bị micro/camera…')).toBeInTheDocument();
    act(() => {
      useCallStore.getState().patch({ waitingPermission: true });
    });
    rerender(<CallOverlay />);
    expect(screen.getByText('Đang chờ cấp quyền micro/camera…')).toBeInTheDocument();
    const cancel = screen.getByRole('button', { name: 'Hủy cuộc gọi' });
    expect(cancel).toBeEnabled();
    fireEvent.click(cancel);
    expect(actions.hangup).toHaveBeenCalled();
  });

  it('chờ ACK call:invite "Đang gọi…", RINGING "Đang đổ chuông…" (aria-live assertive)', () => {
    useCallStore.getState().patch({ call: active({ callId: null, status: null }), localPhase: 'IN_CALL' });
    const { rerender } = render(<CallOverlay />);
    expect(screen.getByText('Đang gọi…').closest('[aria-live]')).toHaveAttribute('aria-live', 'assertive');
    act(() => {
      useCallStore.getState().patch({ call: active({ status: 'RINGING' }) });
    });
    rerender(<CallOverlay />);
    expect(screen.getByText('Đang đổ chuông…')).toBeInTheDocument();
  });

  it('TC-AC-078 TC-CALL-MEDIA-001 không có micro → panel "Không tìm thấy micro…" với "Thử lại" và "Đóng"', () => {
    useCallStore.getState().patch({ call: active({ callId: null, status: null }), mediaError: 'MIC_NOT_FOUND' });
    render(<CallOverlay />);
    expect(screen.getByText('Không tìm thấy micro. Hãy kết nối micro và thử lại.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(actions.retry).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }));
    expect(actions.dismiss).toHaveBeenCalled();
  });

  it('CallEndedNotice: chuỗi §8.6 + "Gọi lại" khi có retry', () => {
    useCallStore.getState().patch({
      call: active({ status: 'MISSED' }),
      ended: { text: 'Không có người trả lời', retry: true, closeAfterMs: 4000 },
    });
    render(<CallOverlay />);
    expect(screen.getByText('Không có người trả lời')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Gọi lại' }));
    expect(actions.callAgain).toHaveBeenCalled();
  });
});

describe('CallOverlay — đang gọi (§3.7)', () => {
  it('ACCEPTED → "Đang kết nối…"; RECONNECTING → "Đang kết nối lại…"; CONNECTED → đồng hồ từ connectedAt; poor → "Kết nối yếu"', () => {
    vi.useFakeTimers({ now: Date.parse('2026-10-27T10:03:12.000Z') });
    useCallStore.getState().patch({ call: active({ status: 'ACCEPTED' }), localPhase: 'IN_CALL', hasLocalVideo: true });
    const { rerender } = render(<CallOverlay />);
    expect(screen.getByText('Đang kết nối…')).toBeInTheDocument();
    act(() => {
      useCallStore.getState().patch({
        call: active({ status: 'CONNECTED', connectedAt: '2026-10-27T10:00:00.000Z' }),
        networkQuality: 'poor',
      });
    });
    rerender(<CallOverlay />);
    expect(screen.getByText('03:12')).toBeInTheDocument();
    expect(screen.getByText('Kết nối yếu')).toBeInTheDocument();
    act(() => {
      useCallStore
        .getState()
        .patch({ call: active({ status: 'RECONNECTING', connectedAt: '2026-10-27T10:00:00.000Z' }) });
    });
    rerender(<CallOverlay />);
    expect(screen.getByText('Đang kết nối lại…')).toBeInTheDocument();
  });

  it('nút Mic / Camera có aria-pressed + phím M / V; "Kết thúc cuộc gọi" → hangup', () => {
    useCallStore
      .getState()
      .patch({ call: active({ status: 'CONNECTED' }), localPhase: 'IN_CALL', hasLocalVideo: true });
    render(<CallOverlay />);
    const mic = screen.getByRole('button', { name: 'Tắt micro' });
    expect(mic).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(mic);
    expect(actions.toggleMic).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: 'm' });
    expect(actions.toggleMic).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(document, { key: 'v' });
    expect(actions.toggleCam).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Kết thúc cuộc gọi' }));
    expect(actions.hangup).toHaveBeenCalled();
  });

  it('AUDIO: không có nút camera', () => {
    useCallStore.getState().patch({ call: active({ status: 'CONNECTED', callType: 'AUDIO' }), localPhase: 'IN_CALL' });
    render(<CallOverlay />);
    expect(screen.queryByRole('button', { name: 'Tắt camera' })).toBeNull();
  });

  it('đồng hồ ≥ 1 giờ dùng h:mm:ss', () => {
    expect(formatCallClock(59)).toBe('00:59');
    expect(formatCallClock(3725)).toBe('1:02:05');
  });
});

describe('Media phía nhận (§4.3, §4.4)', () => {
  it('TC-CALL-MEDIA-010 audio.play() bị chặn autoplay → nút "Chạm để bật âm thanh"; bấm → play lại, nút ẩn', async () => {
    const play = vi
      .spyOn(HTMLMediaElement.prototype, 'play')
      .mockRejectedValueOnce(new DOMException('chặn', 'NotAllowedError'))
      .mockResolvedValue(undefined);
    useCallStore.getState().patch({ call: active({ status: 'CONNECTED' }), localPhase: 'IN_CALL' });
    render(
      <>
        <RemoteAudio stream={stream(track('audio'))} />
        <CallOverlay />
      </>,
    );
    const unlock = await screen.findByRole('button', { name: 'Chạm để bật âm thanh' });
    fireEvent.click(unlock);
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Chạm để bật âm thanh' })).toBeNull();
    });
    expect(play).toHaveBeenCalledTimes(2);
    play.mockRestore();
  });

  it('TC-CALL-MEDIA-011 track video bên kia mute (chuyển app) → Avatar + "Camera đang tạm dừng"; unmute → hiện lại video', () => {
    const v = track('video');
    render(<RemoteVideo stream={stream(track('audio'), v)} peer={BOB} />);
    expect(screen.queryByText('Camera đang tạm dừng')).toBeNull();
    act(() => {
      v.fire('mute');
    });
    expect(screen.getByText('Camera đang tạm dừng')).toBeInTheDocument();
    act(() => {
      v.fire('unmute');
    });
    expect(screen.queryByText('Camera đang tạm dừng')).toBeNull();
  });

  it('TC-AC-071 TC-CALL-MEDIA-011 người kia bấm tắt camera (S.call.remoteVideoStalled) → Avatar + "Camera đang tạm dừng"; khung hình chảy lại → video', () => {
    render(<RemoteVideo stream={stream(track('audio'), track('video'))} peer={BOB} />);
    expect(screen.getByTestId('remote-video')).toBeInTheDocument();
    act(() => {
      useCallStore.getState().patch({ remoteVideoStalled: true });
    });
    expect(screen.getByText('Camera đang tạm dừng')).toBeInTheDocument();
    act(() => {
      useCallStore.getState().patch({ remoteVideoStalled: false });
    });
    expect(screen.queryByText('Camera đang tạm dừng')).toBeNull();
  });

  it('không có track video (VIDEO nhưng người kia thiếu camera) → Avatar + "Camera đang tạm dừng"', () => {
    render(<RemoteVideo stream={stream(track('audio'))} peer={BOB} />);
    expect(screen.getByText('Camera đang tạm dừng')).toBeInTheDocument();
  });
});

describe('Nút gọi trong ChatHeader (§3.3, §6.2)', () => {
  const conv = (over: Partial<Conversation> = {}): Conversation => directConversation({ id: CONV, ...over });
  const header = (c: Conversation) => <ChatHeader conversation={c} onToggleSearch={() => undefined} />;

  it('DIRECT: "Gọi thoại cho Bob" / "Gọi video cho Bob" → startCall với đúng loại', () => {
    renderPage(header(conv()), { path: '/chats/:id', at: `/chats/${CONV}` });
    fireEvent.click(screen.getByRole('button', { name: 'Gọi video cho Bob' }));
    expect(actions.startCall).toHaveBeenCalledWith({ conversationId: CONV, callType: 'VIDEO', peer: BOB });
    fireEvent.click(screen.getByRole('button', { name: 'Gọi thoại cho Bob' }));
    expect(actions.startCall).toHaveBeenLastCalledWith({ conversationId: CONV, callType: 'AUDIO', peer: BOB });
  });

  it('TC-AC-086 TC-CALL-SIG-012 GROUP: không có nút gọi (D-22)', () => {
    renderPage(header(conv({ type: 'GROUP', title: 'Nhóm', memberCount: 3 })), {
      path: '/chats/:id',
      at: `/chats/${CONV}`,
    });
    expect(screen.queryByRole('button', { name: /Gọi thoại cho/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Gọi video cho/ })).toBeNull();
  });

  it('TC-CALL-MEDIA-009 TC-CALL-MEDIA-008 TC-CALL-SIG-013 thiếu HTTPS / WebRTC → nút aria-disabled + tooltip lý do, bấm không gọi', () => {
    for (const [setup, tip] of [
      [() => (support.value = { ok: false, reason: 'INSECURE_CONTEXT' }), 'Cần kết nối HTTPS để gọi điện'],
      [() => (support.value = { ok: false, reason: 'UNSUPPORTED' }), 'Trình duyệt không hỗ trợ gọi điện'],
    ] as const) {
      setup();
      const { unmount } = renderPage(header(conv()), {
        path: '/chats/:id',
        at: `/chats/${CONV}`,
      });
      const btn = screen.getByRole('button', { name: 'Gọi thoại cho Bob' });
      expect(btn).toHaveAttribute('aria-disabled', 'true');
      expect(btn).toHaveAttribute('title', tip);
      fireEvent.click(btn);
      unmount();
    }
    expect(actions.startCall).not.toHaveBeenCalled();
  });
});

describe('CallHistoryList', () => {
  it('trống → "Chưa có cuộc gọi nào"; dòng từ GET /calls: loại, thời lượng hoặc nhãn kết cục, nút "Gọi lại cho {tên}"', async () => {
    let calls: unknown[] = [];
    const fetchMock = vi.fn((input: unknown) =>
      Promise.resolve(urlOf(input) === '/api/v1/calls' ? okResponse(calls) : okResponse([])),
    );
    vi.stubGlobal('fetch', fetchMock);
    const { unmount } = renderPage(<CallHistoryList />, { path: '/chats' });
    expect(await screen.findByText('Chưa có cuộc gọi nào')).toBeInTheDocument();
    unmount();
    const me = rawUserPublic({ ...BOB_USER, id: ME, username: 'alice', displayName: 'Alice' });
    const bob = rawUserPublic(BOB_USER);
    calls = [
      {
        _id: 'a'.repeat(24),
        conversationId: CONV,
        callerId: me,
        receiverId: bob,
        type: 'VIDEO',
        status: 'COMPLETED',
        startedAt: '2026-10-27T09:00:00.000Z',
        answeredAt: '2026-10-27T09:00:05.000Z',
        endedAt: '2026-10-27T09:03:17.000Z',
        duration: 192,
        createdAt: '2026-10-27T09:00:00.000Z',
      },
      {
        _id: 'b'.repeat(24),
        conversationId: CONV,
        callerId: bob,
        receiverId: me,
        type: 'AUDIO',
        status: 'MISSED',
        startedAt: '2026-10-27T08:00:00.000Z',
        createdAt: '2026-10-27T08:00:00.000Z',
      },
    ];
    renderPage(<CallHistoryList />, { path: '/chats' });
    expect(await screen.findByText('03:12')).toBeInTheDocument();
    expect(screen.getByText('Nhỡ')).toBeInTheDocument();
    expect(screen.getByText('Cuộc gọi video')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Gọi lại cho Bob' })).toHaveLength(2);
    fireEvent.click(screen.getAllByRole('button', { name: 'Gọi lại cho Bob' })[1] as HTMLElement);
    expect(actions.startCall).toHaveBeenCalledWith({ conversationId: CONV, callType: 'AUDIO', peer: BOB });
  });
});

describe('chi tiết InCallScreen (§3.7)', () => {
  const mobile = (on: boolean) => {
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: on && q.includes('max-width'),
      media: q,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
  };

  it('"Đổi camera" chỉ khi ≥ 2 camera (VIDEO); bấm → switchCamera', () => {
    useCallStore.getState().patch({
      call: active({ status: 'CONNECTED' }),
      localPhase: 'IN_CALL',
      hasLocalVideo: true,
      cameraCount: 1,
    });
    const { rerender } = render(<CallOverlay />);
    expect(screen.queryByRole('button', { name: 'Đổi camera' })).toBeNull();
    act(() => {
      useCallStore.getState().patch({ cameraCount: 2 });
    });
    rerender(<CallOverlay />);
    fireEvent.click(screen.getByRole('button', { name: 'Đổi camera' }));
    expect(actions.switchCamera).toHaveBeenCalled();
  });

  it('"Chọn loa" chỉ khi trình duyệt hỗ trợ setSinkId; chọn thiết bị → setSpeaker; RemoteAudio áp sinkId', async () => {
    useCallStore.getState().patch({
      call: active({ status: 'CONNECTED', callType: 'AUDIO' }),
      localPhase: 'IN_CALL',
      audioOutputs: [{ deviceId: 'spk', label: 'Loa ngoài' }],
    });
    const { unmount } = render(<CallOverlay />);
    expect(screen.queryByRole('button', { name: 'Chọn loa' })).toBeNull();
    unmount();
    const setSinkId = vi.fn(() => Promise.resolve());
    Object.defineProperty(HTMLMediaElement.prototype, 'setSinkId', { value: setSinkId, configurable: true });
    try {
      render(<CallOverlay />);
      fireEvent.click(screen.getByRole('button', { name: 'Chọn loa' }));
      fireEvent.click(screen.getByRole('menuitemradio', { name: 'Loa ngoài' }));
      expect(actions.setSpeaker).toHaveBeenCalledWith('spk');
      act(() => {
        useCallStore.getState().patch({ sinkId: 'spk', remoteStream: stream(track('audio')) });
      });
      await waitFor(() => {
        expect(setSinkId).toHaveBeenCalledWith('spk');
      });
    } finally {
      delete (HTMLMediaElement.prototype as { setSinkId?: unknown }).setSinkId;
    }
  });

  it('VIDEO trên mobile: ẩn điều khiển sau 4 s không chạm, chạm hiện lại; không ẩn khi focus trong thanh điều khiển; desktop luôn hiện', () => {
    vi.useFakeTimers();
    mobile(true);
    useCallStore
      .getState()
      .patch({ call: active({ status: 'CONNECTED' }), localPhase: 'IN_CALL', hasLocalVideo: true });
    const { unmount } = render(<CallOverlay />);
    const bar = screen.getByTestId('call-controls');
    expect(bar).toHaveAttribute('data-hidden', 'false');
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(bar).toHaveAttribute('data-hidden', 'true');
    fireEvent.pointerDown(screen.getByTestId('in-call'));
    expect(bar).toHaveAttribute('data-hidden', 'false');
    act(() => {
      screen.getByRole('button', { name: 'Tắt micro' }).focus();
    });
    act(() => {
      vi.advanceTimersByTime(8000);
    });
    expect(bar).toHaveAttribute('data-hidden', 'false');
    unmount();
    mobile(false);
    render(<CallOverlay />);
    act(() => {
      vi.advanceTimersByTime(8000);
    });
    expect(screen.getByTestId('call-controls')).toHaveAttribute('data-hidden', 'false');
  });

  it('wake lock: VIDEO + CONNECTED → request("screen"); tab ẩn hoặc kết thúc → release; AUDIO không xin', async () => {
    const release = vi.fn(() => Promise.resolve());
    const request = vi.fn(() => Promise.resolve({ release }));
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
    try {
      useCallStore
        .getState()
        .patch({ call: active({ status: 'CONNECTED' }), localPhase: 'IN_CALL', hasLocalVideo: true });
      const { unmount } = render(<CallOverlay />);
      await waitFor(() => {
        expect(request).toHaveBeenCalledWith('screen');
      });
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      await waitFor(() => {
        expect(release).toHaveBeenCalledTimes(1);
      });
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      await waitFor(() => {
        expect(request).toHaveBeenCalledTimes(2);
      });
      unmount();
      await waitFor(() => {
        expect(release).toHaveBeenCalledTimes(2);
      });
      request.mockClear();
      useCallStore.getState().patch({ call: active({ status: 'CONNECTED', callType: 'AUDIO' }) });
      render(<CallOverlay />);
      await act(() => Promise.resolve());
      expect(request).not.toHaveBeenCalled();
    } finally {
      delete (navigator as { wakeLock?: unknown }).wakeLock;
    }
  });

  it('PiP mặc định góc dưới phải; kéo tới gần góc trên trái → dính góc đó; double-click đổi chỗ local/remote', () => {
    useCallStore.getState().patch({
      call: active({ status: 'CONNECTED' }),
      localPhase: 'IN_CALL',
      hasLocalVideo: true,
      localStream: stream(track('audio'), track('video')),
      remoteStream: stream(track('audio'), track('video')),
    });
    render(<CallOverlay />);
    const pip = screen.getByTestId('pip');
    expect(pip).toHaveAttribute('data-corner', 'br');
    vi.stubGlobal('innerWidth', 1000);
    vi.stubGlobal('innerHeight', 800);
    fireEvent.pointerDown(pip, { clientX: 900, clientY: 700, pointerId: 1 });
    fireEvent.pointerMove(pip, { clientX: 120, clientY: 90, pointerId: 1 });
    fireEvent.pointerUp(pip, { clientX: 120, clientY: 90, pointerId: 1 });
    expect(pip).toHaveAttribute('data-corner', 'tl');
    expect(screen.getByTestId('in-call')).toHaveAttribute('data-swapped', 'false');
    fireEvent.doubleClick(pip);
    expect(screen.getByTestId('in-call')).toHaveAttribute('data-swapped', 'true');
  });
});

describe('nút gọi bị khóa sau RATE_LIMITED (§4.3: disabled 60 s)', () => {
  it('callBlockedUntil > now → aria-disabled + tooltip "Bạn thao tác quá nhanh…"; hết 60 s → bấm được', () => {
    vi.useFakeTimers({ now: Date.parse('2026-10-27T10:00:00.000Z') });
    useCallStore.getState().patch({ callBlockedUntil: Date.now() + 60_000 });
    const conv: Conversation = directConversation({ id: CONV });
    renderPage(<ChatHeader conversation={conv} onToggleSearch={() => undefined} />, {
      path: '/chats/:id',
      at: `/chats/${CONV}`,
    });
    const btn = screen.getByRole('button', { name: 'Gọi thoại cho Bob' });
    expect(btn).toHaveAttribute('aria-disabled', 'true');
    expect(btn).toHaveAttribute('title', 'Bạn thao tác quá nhanh, vui lòng thử lại sau');
    fireEvent.click(btn);
    expect(actions.startCall).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(btn).not.toHaveAttribute('aria-disabled');
    fireEvent.click(btn);
    expect(actions.startCall).toHaveBeenCalled();
  });
});

describe('cuộc gọi đến hết hạn theo ringExpiresAt', () => {
  it('không nhận được call:end (mất mạng) → tự đóng sau ringExpiresAt + 2 s, toast "Cuộc gọi nhỡ từ Bob"', () => {
    vi.useFakeTimers({ now: Date.parse('2026-10-27T10:00:00.000Z') });
    useCallStore.getState().patch({
      incoming: {
        callId: CALL,
        conversationId: CONV,
        callType: 'AUDIO',
        caller: BOB,
        ringExpiresAt: '2026-10-27T10:00:45.000Z',
      },
    });
    render(<IncomingCallScreen />);
    act(() => {
      vi.advanceTimersByTime(46_000);
    });
    expect(useCallStore.getState().incoming).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(1_500);
    });
    expect(useCallStore.getState().incoming).toBeNull();
    expect(useUiStore.getState().toasts[0]?.text).toBe('Cuộc gọi nhỡ từ Bob');
  });
});
