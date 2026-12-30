// Unit: call-controller — điều phối PeerSession ↔ socket ↔ call.store theo giao thức cuộc gọi của hustalo-server
// (call:invite/accept/reject/busy/end có ACK; call:offer/answer/ice gửi thẳng tới targetUserId; server hẹn giờ 30 s
// rồi phát call:end { status: 'MISSED' }). Socket, emit, media, PeerSession đều giả.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { vi as t } from '../../i18n/vi';
import { CALL_MAX_ICE_RESTARTS, CALL_RING_TIMEOUT_MS, EVENTS, type IceServersResponse } from '../../lib/api/contract';
import { MediaError, type MediaRequest } from '../../lib/webrtc/media';
import type { PeerSessionDeps } from '../../lib/webrtc/peer-session';
import { useCallStore } from '../../stores/call.store';
import { FakeSocket } from '../../test/fake-socket';
import { createCallController, endedNotice, type CallControllerDeps, type PeerLike } from './call-controller';

const CALL = '6720d1b2c3d4e5f601234701';
const CONV = '6720b1b2c3d4e5f601234501';
const BOB = { id: '6720a1b2c3d4e5f601234562', displayName: 'Bob', avatarUrl: null };
const ICE: IceServersResponse = {
  iceServers: [{ urls: ['turn:localhost:3478'], username: 'u', credential: 'c' }],
  iceTransportPolicy: 'all',
  expiresAt: '2099-01-01T00:00:00.000Z',
};
type Ack = { ok: boolean; data?: unknown; error?: { code: string; message: string } };

const mkTrack = (kind: 'audio' | 'video') => ({
  kind,
  stop: vi.fn(),
  enabled: true,
  getSettings: () => ({ deviceId: `${kind}-1` }),
  readyState: 'live',
  label: `${kind}-label`,
});
const mkStream = (...tracks: ReturnType<typeof mkTrack>[]) =>
  ({
    getTracks: () => tracks,
    getAudioTracks: () => tracks.filter((x) => x.kind === 'audio'),
    getVideoTracks: () => tracks.filter((x) => x.kind === 'video'),
  }) as unknown as MediaStream;

let socket: FakeSocket;
let emit: ReturnType<typeof vi.fn<(event: string, payload: unknown) => Promise<Ack>>>;
let send: ReturnType<typeof vi.fn<(event: string, payload: unknown) => void>>;
let peers: (PeerLike & { deps: PeerSessionDeps })[];
let deps: CallControllerDeps;
let navigate: ReturnType<typeof vi.fn>;
let closeOverlay: ReturnType<typeof vi.fn>;
let toast: ReturnType<typeof vi.fn>;
let finished: ReturnType<typeof vi.fn>;
let devChange: (() => void) | null;
let devices: MediaDeviceInfo[];

const okMedia = (s = mkStream(mkTrack('audio'))) =>
  vi.fn((): MediaRequest => ({
    promise: Promise.resolve({ stream: s, video: false, warning: null }),
    cancel: vi.fn(),
  }));

/** ACK call:invite thành công: server trả CallLog vừa tạo. */
const inviteOk = () =>
  emit.mockImplementation((ev) =>
    Promise.resolve(ev === EVENTS.CALL_INVITE ? { ok: true, data: { _id: CALL, status: 'RINGING' } } : { ok: true }),
  );

function setup(over: Partial<CallControllerDeps> = {}) {
  socket = new FakeSocket();
  socket.connected = true;
  emit = vi.fn<(event: string, payload: unknown) => Promise<Ack>>(() => Promise.resolve({ ok: true }));
  send = vi.fn<(event: string, payload: unknown) => void>();
  peers = [];
  navigate = vi.fn();
  closeOverlay = vi.fn();
  toast = vi.fn();
  finished = vi.fn();
  devChange = null;
  devices = [{ deviceId: 'audio-1', kind: 'audioinput', label: 'Micro tích hợp', groupId: '' } as MediaDeviceInfo];
  deps = {
    socket: socket as unknown as CallControllerDeps['socket'],
    emit,
    send,
    requestMedia: okMedia(),
    ice: { get: vi.fn(() => Promise.resolve(ICE)), forRestart: vi.fn(() => Promise.resolve(ICE)) },
    createPeer: (d) => {
      const p = {
        deps: d,
        addLocalStream: vi.fn(),
        createOffer: vi.fn((o?: { iceRestart?: boolean }) =>
          Promise.resolve({ revision: o?.iceRestart ? 2 : 1, sdp: o?.iceRestart ? 'offer-r' : 'offer' }),
        ),
        handleOffer: vi.fn((rev: number) => Promise.resolve({ revision: rev, sdp: 'answer' })),
        handleAnswer: vi.fn(() => Promise.resolve(true)),
        addRemoteCandidate: vi.fn(() => Promise.resolve()),
        updateIceServers: vi.fn(),
        setMicEnabled: vi.fn(),
        setCamEnabled: vi.fn(() => Promise.resolve()),
        replaceAudioTrack: vi.fn(() => Promise.resolve()),
        replaceVideoTrack: vi.fn(() => Promise.resolve()),
        statsSnapshot: vi.fn((): Promise<RTCStats[]> =>
          Promise.resolve([{ id: 'cp', type: 'candidate-pair', timestamp: 1 }]),
        ),
        close: vi.fn(),
      };
      peers.push(p);
      return p;
    },
    getUserMedia: vi.fn(() => Promise.resolve(mkStream(mkTrack('audio')))),
    resolveUser: vi.fn(() => Promise.resolve({ ...BOB })),
    devices: {
      enumerate: () => Promise.resolve(devices),
      onChange: (fn) => {
        devChange = fn;
        return () => {
          devChange = null;
        };
      },
    },
    navigate,
    closeOverlay,
    toast,
    onCallFinished: finished,
    ...over,
  };
  const c = createCallController(deps);
  c.start();
  return c;
}

const acked = (event: string) => emit.mock.calls.filter((x) => x[0] === event).map((x) => x[1]);
const sent = (event: string) => send.mock.calls.filter((x) => x[0] === event).map((x) => x[1]);
const flush = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers();
  useCallStore.getState().reset();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('gọi đi', () => {
  it('media → call:invite {receiverId, type, conversationId} → RINGING, /call/:id → call:accept → PeerSession caller, call:offer', async () => {
    const c = setup();
    inviteOk();
    const p = c.startCall({ conversationId: CONV, callType: 'AUDIO', peer: BOB });
    expect(useCallStore.getState().localPhase).toBe('PREPARING_MEDIA');
    await p;
    expect(acked(EVENTS.CALL_INVITE)).toEqual([{ receiverId: BOB.id, type: 'AUDIO', conversationId: CONV }]);
    expect(useCallStore.getState().call).toMatchObject({ callId: CALL, status: 'RINGING', role: 'caller' });
    expect(navigate).toHaveBeenCalledWith(`/call/${CALL}`);
    socket.emit(EVENTS.CALL_ACCEPT, { callId: CALL, receiverId: BOB.id });
    await flush();
    expect(peers).toHaveLength(1);
    expect(peers[0]?.deps.role).toBe('caller');
    expect(peers[0]?.deps.config.iceServers).toEqual(ICE.iceServers);
    expect(peers[0]?.addLocalStream).toHaveBeenCalledWith(expect.anything(), { wantVideo: false });
    expect(sent(EVENTS.CALL_OFFER)).toEqual([
      { targetUserId: BOB.id, callId: CALL, sdp: { type: 'offer', sdp: 'offer', revision: 1 } },
    ]);
  });

  it('gọi lại từ lịch sử không có conversationId → invite không kèm conversationId', async () => {
    const c = setup();
    inviteOk();
    await c.startCall({ conversationId: null, callType: 'VIDEO', peer: BOB });
    expect(acked(EVENTS.CALL_INVITE)).toEqual([{ receiverId: BOB.id, type: 'VIDEO' }]);
  });

  it('không có micro → không gửi call:invite, hiện lỗi "Không tìm thấy micro…"', async () => {
    const c = setup({
      requestMedia: vi.fn(() => ({ promise: Promise.reject(new MediaError('MIC_NOT_FOUND')), cancel: vi.fn() })),
    });
    await c.startCall({ conversationId: CONV, callType: 'AUDIO', peer: BOB });
    expect(acked(EVENTS.CALL_INVITE)).toHaveLength(0);
    expect(useCallStore.getState().mediaError).toBe('MIC_NOT_FOUND');
  });

  it('chờ quyền quá 3 s → "Đang chờ cấp quyền…"; "Hủy" → hủy xin media, không gửi invite', async () => {
    const cancel = vi.fn();
    const c = setup({ requestMedia: vi.fn(() => ({ promise: new Promise<never>(() => undefined), cancel })) });
    void c.startCall({ conversationId: CONV, callType: 'VIDEO', peer: BOB });
    await vi.advanceTimersByTimeAsync(3000);
    expect(useCallStore.getState().waitingPermission).toBe(true);
    c.hangup();
    expect(cancel).toHaveBeenCalled();
    expect(closeOverlay).toHaveBeenCalled();
    expect(useCallStore.getState().call).toBeNull();
    expect(acked(EVENTS.CALL_INVITE)).toHaveLength(0);
  });

  it('VIDEO thiếu camera → toast cảnh báo, vẫn gọi VIDEO', async () => {
    const c = setup({
      requestMedia: vi.fn(() => ({
        promise: Promise.resolve({
          stream: mkStream(mkTrack('audio')),
          video: false,
          warning: 'CAMERA_NOT_FOUND' as const,
        }),
        cancel: vi.fn(),
      })),
    });
    inviteOk();
    await c.startCall({ conversationId: CONV, callType: 'VIDEO', peer: BOB });
    expect(toast).toHaveBeenCalledWith('warning', t.calls.media.CAMERA_NOT_FOUND);
    expect(acked(EVENTS.CALL_INVITE)).toEqual([{ receiverId: BOB.id, type: 'VIDEO', conversationId: CONV }]);
    expect(useCallStore.getState().hasLocalVideo).toBe(false);
  });

  it('ACK lỗi call:invite → thông báo kết thúc theo mã; dừng media', async () => {
    for (const [code, text] of [
      ['INVALID_TARGET', t.calls.inviteError.INVALID_TARGET],
      ['RATE_LIMITED', t.calls.inviteError.RATE_LIMITED],
      ['USER_BLOCKED', t.calls.inviteError.USER_BLOCKED],
      ['SOCKET_ERROR', t.calls.inviteError.SOCKET_ERROR],
      ['MA_LA', t.calls.inviteError.SERVICE_UNAVAILABLE],
    ] as const) {
      useCallStore.getState().reset();
      const a = mkTrack('audio');
      const c = setup({ requestMedia: okMedia(mkStream(a)) });
      emit.mockResolvedValue({ ok: false, error: { code, message: '' } });
      await c.startCall({ conversationId: CONV, callType: 'AUDIO', peer: BOB });
      expect(useCallStore.getState().ended?.text, code).toBe(text);
      expect(a.stop, code).toHaveBeenCalled();
      c.stop();
    }
  });

  it('call:reject → "Đã từ chối"; call:busy → "Người nhận đang bận"; cả hai dừng media', async () => {
    for (const [ev, text] of [
      [EVENTS.CALL_REJECT, t.calls.ended.REJECTED],
      [EVENTS.CALL_BUSY, t.calls.ended.BUSY],
    ] as const) {
      useCallStore.getState().reset();
      const a = mkTrack('audio');
      const c = setup({ requestMedia: okMedia(mkStream(a)) });
      inviteOk();
      await c.startCall({ conversationId: CONV, callType: 'AUDIO', peer: BOB });
      socket.emit(ev, { callId: CALL, receiverId: BOB.id });
      expect(useCallStore.getState().ended?.text, ev).toBe(text);
      expect(a.stop, ev).toHaveBeenCalled();
      c.stop();
    }
  });

  it(`server hết ${CALL_RING_TIMEOUT_MS / 1000} s gửi call:end MISSED → "Không trả lời" + nút gọi lại`, async () => {
    const c = setup();
    inviteOk();
    await c.startCall({ conversationId: CONV, callType: 'AUDIO', peer: BOB });
    socket.emit(EVENTS.CALL_END, { callId: CALL, fromUserId: BOB.id, status: 'MISSED' });
    expect(useCallStore.getState().ended).toEqual(endedNotice('MISSED', 'caller'));
    expect(finished).toHaveBeenCalled();
  });

  it('dự phòng: không nhận call:end của server → tự kết thúc MISSED sau thời gian đổ chuông', async () => {
    const c = setup();
    inviteOk();
    await c.startCall({ conversationId: CONV, callType: 'AUDIO', peer: BOB });
    await vi.advanceTimersByTimeAsync(CALL_RING_TIMEOUT_MS + 5000);
    expect(acked(EVENTS.CALL_END)).toEqual([{ callId: CALL, targetUserId: BOB.id }]);
    expect(useCallStore.getState().ended?.text).toBe(t.calls.ended.MISSED);
  });

  it('"Hủy" khi đang đổ chuông → call:end {callId, targetUserId}, đóng không thông báo', async () => {
    const c = setup();
    inviteOk();
    await c.startCall({ conversationId: CONV, callType: 'AUDIO', peer: BOB });
    c.hangup();
    expect(acked(EVENTS.CALL_END)).toEqual([{ callId: CALL, targetUserId: BOB.id }]);
    expect(useCallStore.getState().ended).toBeNull();
    expect(useCallStore.getState().call).toBeNull();
  });

  it('"Hủy" trong lúc chờ ACK call:invite → khi ACK về gửi call:end cho cuộc gọi server vừa tạo', async () => {
    const c = setup();
    let resolveInvite: (a: Ack) => void = () => undefined;
    emit.mockImplementation((ev) =>
      ev === EVENTS.CALL_INVITE
        ? new Promise<Ack>((r) => {
            resolveInvite = r;
          })
        : Promise.resolve({ ok: true }),
    );
    const p = c.startCall({ conversationId: CONV, callType: 'AUDIO', peer: BOB });
    await flush();
    expect(useCallStore.getState().localPhase).toBe('IN_CALL'); // "Đang gọi…"
    c.hangup();
    resolveInvite({ ok: true, data: { _id: CALL, status: 'RINGING' } });
    await p;
    expect(acked(EVENTS.CALL_END)).toEqual([{ callId: CALL, targetUserId: BOB.id }]);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('ACK RATE_LIMITED → khóa nút gọi 60 s; gọi lại trong lúc khóa không xin media', async () => {
    const requestMedia = okMedia();
    const c = setup({ requestMedia });
    emit.mockResolvedValue({ ok: false, error: { code: 'RATE_LIMITED', message: '' } });
    const t0 = Date.now();
    await c.startCall({ conversationId: CONV, callType: 'AUDIO', peer: BOB });
    expect(useCallStore.getState().callBlockedUntil).toBe(t0 + 60_000);
    await vi.advanceTimersByTimeAsync(3000);
    requestMedia.mockClear();
    await c.startCall({ conversationId: CONV, callType: 'AUDIO', peer: BOB });
    expect(requestMedia).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60_000);
    await c.startCall({ conversationId: CONV, callType: 'AUDIO', peer: BOB });
    expect(requestMedia).toHaveBeenCalledTimes(1);
  });
});

describe('gọi đến', () => {
  const invite = { callId: CALL, callerId: BOB.id, type: 'VIDEO', conversationId: CONV };

  it('call:invite → màn hình gọi đến (tên lấy từ GET /users/:id); Trả lời → call:accept {callId, callerId} → PeerSession callee', async () => {
    const c = setup();
    socket.emit(EVENTS.CALL_INVITE, invite);
    expect(useCallStore.getState().incoming).toMatchObject({ callId: CALL, callType: 'VIDEO' });
    expect(useCallStore.getState().incoming?.caller.displayName).toBe(t.calls.unknownCaller);
    await flush();
    expect(deps.resolveUser).toHaveBeenCalledWith(BOB.id);
    expect(useCallStore.getState().incoming?.caller.displayName).toBe('Bob');
    await c.answer({ audioOnly: false });
    expect(acked(EVENTS.CALL_ACCEPT)).toEqual([{ callId: CALL, callerId: BOB.id }]);
    expect(navigate).toHaveBeenCalledWith(`/call/${CALL}`);
    expect(useCallStore.getState().incoming).toBeNull();
    expect(peers[0]?.deps.role).toBe('callee');
    expect(sent(EVENTS.CALL_OFFER)).toHaveLength(0); // callee chờ offer của caller
  });

  it('offer của caller → call:answer gửi lại đúng người gọi', async () => {
    const c = setup();
    socket.emit(EVENTS.CALL_INVITE, invite);
    await c.answer({ audioOnly: false });
    socket.emit(EVENTS.CALL_OFFER, {
      callId: CALL,
      fromUserId: BOB.id,
      sdp: { type: 'offer', sdp: 'remote-offer', revision: 1 },
    });
    await flush();
    expect(peers[0]?.handleOffer).toHaveBeenCalledWith(1, 'remote-offer');
    expect(sent(EVENTS.CALL_ANSWER)).toEqual([
      { targetUserId: BOB.id, callId: CALL, sdp: { type: 'answer', sdp: 'answer', revision: 1 } },
    ]);
  });

  it('offer + ICE của caller đến trước khi callee có PeerSession (chờ ACK accept / TURN) → vẫn trả call:answer', async () => {
    const c = setup();
    let resolveIce: (v: IceServersResponse) => void = () => undefined;
    vi.mocked(deps.ice.get).mockImplementationOnce(
      () =>
        new Promise<IceServersResponse>((r) => {
          resolveIce = r;
        }),
    );
    socket.emit(EVENTS.CALL_INVITE, invite);
    const cand = {
      candidate: 'candidate:1 1 udp 1 10.0.0.2 5000 typ host',
      sdpMid: '0',
      sdpMLineIndex: 0,
      usernameFragment: null,
    };
    // Caller nhận call:accept và gửi offer ngay — trước khi ACK của callee về.
    emit.mockImplementation((ev) => {
      if (ev === EVENTS.CALL_ACCEPT) {
        socket.emit(EVENTS.CALL_OFFER, {
          callId: CALL,
          fromUserId: BOB.id,
          sdp: { type: 'offer', sdp: 'early', revision: 1 },
        });
      }
      return Promise.resolve({ ok: true });
    });
    const answering = c.answer({ audioOnly: false });
    await flush();
    socket.emit(EVENTS.CALL_ICE, { callId: CALL, fromUserId: BOB.id, candidate: { ...cand, revision: 1 } });
    expect(peers).toHaveLength(0); // vẫn đang chờ TURN credentials
    resolveIce(ICE);
    await answering;
    await flush();
    expect(peers[0]?.handleOffer).toHaveBeenCalledWith(1, 'early');
    expect(peers[0]?.addRemoteCandidate).toHaveBeenCalledWith(1, cand);
    expect(sent(EVENTS.CALL_ANSWER)).toEqual([
      { targetUserId: BOB.id, callId: CALL, sdp: { type: 'answer', sdp: 'answer', revision: 1 } },
    ]);
  });

  it('"Trả lời bằng âm thanh" → requestMedia audioOnly', async () => {
    const requestMedia = okMedia();
    const c = setup({ requestMedia });
    socket.emit(EVENTS.CALL_INVITE, invite);
    await c.answer({ audioOnly: true });
    expect(requestMedia).toHaveBeenCalledWith('VIDEO', { audioOnly: true });
  });

  it('bị từ chối quyền media khi trả lời → call:reject, hiện hướng dẫn cấp quyền, không accept', async () => {
    const c = setup({
      requestMedia: vi.fn(() => ({ promise: Promise.reject(new MediaError('PERMISSION_DENIED')), cancel: vi.fn() })),
    });
    socket.emit(EVENTS.CALL_INVITE, invite);
    await c.answer({ audioOnly: false });
    expect(acked(EVENTS.CALL_ACCEPT)).toHaveLength(0);
    expect(acked(EVENTS.CALL_REJECT)).toEqual([{ callId: CALL, callerId: BOB.id }]);
    expect(useCallStore.getState().mediaError).toBe('PERMISSION_DENIED');
  });

  it('ACK lỗi call:accept (CALL_NOT_FOUND — đã hết giờ) → đóng, toast, dừng media', async () => {
    const a = mkTrack('audio');
    const c = setup({ requestMedia: okMedia(mkStream(a)) });
    socket.emit(EVENTS.CALL_INVITE, invite);
    emit.mockResolvedValue({ ok: false, error: { code: 'CALL_NOT_FOUND', message: '' } });
    await c.answer({ audioOnly: false });
    expect(useCallStore.getState().incoming).toBeNull();
    expect(useCallStore.getState().call).toBeNull();
    expect(toast).toHaveBeenCalledWith('call', t.calls.ended.HANGUP);
    expect(a.stop).toHaveBeenCalled();
  });

  it('Từ chối → call:reject {callId, callerId}, đóng màn hình', async () => {
    const c = setup();
    socket.emit(EVENTS.CALL_INVITE, invite);
    await c.reject();
    expect(acked(EVENTS.CALL_REJECT)).toEqual([{ callId: CALL, callerId: BOB.id }]);
    expect(useCallStore.getState().incoming).toBeNull();
  });

  it('call:end trong lúc đổ chuông (người gọi hủy / hết giờ) → đóng + toast "Cuộc gọi nhỡ từ Bob"', async () => {
    setup();
    socket.emit(EVENTS.CALL_INVITE, invite);
    await flush();
    socket.emit(EVENTS.CALL_END, { callId: CALL, fromUserId: BOB.id, status: 'MISSED' });
    expect(useCallStore.getState().incoming).toBeNull();
    expect(toast).toHaveBeenCalledWith('call', t.calls.missedFrom('Bob'));
  });

  it('đang có cuộc gọi khác → tự trả call:busy cho người gọi mới', async () => {
    const c = setup();
    inviteOk();
    await c.startCall({ conversationId: CONV, callType: 'AUDIO', peer: BOB });
    const other = '6720d1b2c3d4e5f601234799';
    socket.emit(EVENTS.CALL_INVITE, { callId: other, callerId: '6720a1b2c3d4e5f601234563', type: 'AUDIO' });
    expect(acked(EVENTS.CALL_BUSY)).toEqual([{ callId: other, callerId: '6720a1b2c3d4e5f601234563' }]);
    expect(useCallStore.getState().call?.callId).toBe(CALL);
  });
});

describe('trong cuộc gọi', () => {
  async function connected(c: ReturnType<typeof setup>) {
    inviteOk();
    await c.startCall({ conversationId: CONV, callType: 'AUDIO', peer: BOB });
    socket.emit(EVENTS.CALL_ACCEPT, { callId: CALL, receiverId: BOB.id });
    await flush();
    const peer = peers[0] as PeerLike & { deps: PeerSessionDeps };
    peer.deps.onReport('connected');
    return peer;
  }

  it('ICE connected → CONNECTED (đặt connectedAt); bên kia call:end → "Cuộc gọi đã kết thúc", đóng PeerSession', async () => {
    const c = setup();
    const peer = await connected(c);
    expect(useCallStore.getState().call?.status).toBe('CONNECTED');
    expect(useCallStore.getState().call?.connectedAt).not.toBeNull();
    socket.emit(EVENTS.CALL_END, { callId: CALL, fromUserId: BOB.id });
    expect(peer.close).toHaveBeenCalled();
    expect(useCallStore.getState().ended?.text).toBe(t.calls.ended.HANGUP);
    await vi.advanceTimersByTimeAsync(endedNotice('HANGUP', 'caller')?.closeAfterMs ?? 0);
    expect(closeOverlay).toHaveBeenCalled();
  });

  it('candidate cục bộ → call:ice {targetUserId, callId, candidate+revision}; candidate rỗng (kết thúc gom) bỏ qua', async () => {
    const c = setup();
    const peer = await connected(c);
    const cand = {
      candidate: 'candidate:1 1 udp 1 10.0.0.1 5000 typ host',
      sdpMid: '0',
      sdpMLineIndex: 0,
      usernameFragment: null,
    };
    peer.deps.onLocalCandidate(1, cand);
    peer.deps.onLocalCandidate(1, { ...cand, candidate: '' });
    expect(sent(EVENTS.CALL_ICE)).toEqual([
      { targetUserId: BOB.id, callId: CALL, candidate: { ...cand, revision: 1 } },
    ]);
    socket.emit(EVENTS.CALL_ICE, { callId: CALL, fromUserId: BOB.id, candidate: { ...cand, revision: 1 } });
    await flush();
    expect(peer.addRemoteCandidate).toHaveBeenCalledWith(1, cand);
  });

  it('answer của callee → handleAnswer; event của cuộc gọi khác bị bỏ', async () => {
    const c = setup();
    const peer = await connected(c);
    socket.emit(EVENTS.CALL_ANSWER, {
      callId: CALL,
      fromUserId: BOB.id,
      sdp: { type: 'answer', sdp: 'a', revision: 1 },
    });
    socket.emit(EVENTS.CALL_ANSWER, {
      callId: 'khac',
      fromUserId: BOB.id,
      sdp: { type: 'answer', sdp: 'x', revision: 1 },
    });
    await flush();
    expect(peer.handleAnswer).toHaveBeenCalledTimes(1);
    expect(peer.handleAnswer).toHaveBeenCalledWith(1, 'a');
  });

  it(`caller cần ICE restart: credential mới → updateIceServers → offer iceRestart; quá ${CALL_MAX_ICE_RESTARTS} lần → NETWORK_FAILURE`, async () => {
    const c = setup();
    const peer = await connected(c);
    peer.deps.onReport('disconnected');
    expect(useCallStore.getState().call?.status).toBe('RECONNECTING');
    for (let i = 0; i < CALL_MAX_ICE_RESTARTS; i += 1) {
      peer.deps.onNeedIceRestart();
      await flush();
    }
    expect(peer.updateIceServers).toHaveBeenCalledTimes(CALL_MAX_ICE_RESTARTS);
    expect(sent(EVENTS.CALL_OFFER).slice(1)).toEqual(
      Array(CALL_MAX_ICE_RESTARTS).fill({
        targetUserId: BOB.id,
        callId: CALL,
        sdp: { type: 'offer', sdp: 'offer-r', revision: 2 },
      }),
    );
    peer.deps.onNeedIceRestart();
    await flush();
    expect(acked(EVENTS.CALL_END)).toEqual([{ callId: CALL, targetUserId: BOB.id }]);
    expect(useCallStore.getState().ended?.text).toBe(t.calls.ended.NETWORK_FAILURE);
  });

  describe('mất mạng sau khi đã CONNECTED', () => {
    let online: boolean;
    let fireOnline: () => void;
    const network = {
      isOnline: () => online,
      onOnline: (fn: () => void) => {
        fireOnline = fn;
        return () => undefined;
      },
    };
    const restartOffers = () => sent(EVENTS.CALL_OFFER).slice(1);

    /** ICE mất kết nối khi máy offline: PeerSession báo disconnected rồi yêu cầu ICE restart. */
    const loseNetwork = async (peer: { deps: PeerSessionDeps }) => {
      online = false;
      peer.deps.onReport('disconnected');
      peer.deps.onNeedIceRestart();
      await flush();
    };

    beforeEach(() => {
      online = true;
    });

    it('offline → hoãn ICE restart, không tốn lượt; có mạng lại → offer iceRestart → CONNECTED', async () => {
      const peer = await connected(setup({ network }));
      await loseNetwork(peer);
      for (let i = 0; i < CALL_MAX_ICE_RESTARTS; i += 1) peer.deps.onNeedIceRestart();
      await flush();
      expect(restartOffers()).toHaveLength(0);
      expect(useCallStore.getState().call?.status).toBe('RECONNECTING');

      online = true;
      fireOnline();
      await flush();
      expect(restartOffers()).toEqual([
        { targetUserId: BOB.id, callId: CALL, sdp: { type: 'offer', sdp: 'offer-r', revision: 2 } },
      ]);
      peer.deps.onReport('connected');
      expect(useCallStore.getState().call?.status).toBe('CONNECTED');
    });

    it('có mạng nhưng socket chưa nối lại → chờ connect mới gửi offer (gửi sớm là mất), chỉ gửi một lần', async () => {
      const peer = await connected(setup({ network }));
      socket.connected = false;
      await loseNetwork(peer);
      online = true;
      fireOnline();
      await flush();
      expect(restartOffers()).toHaveLength(0);

      socket.connected = true;
      socket.emit('connect');
      fireOnline();
      await flush();
      expect(restartOffers()).toHaveLength(1);
    });

    it('ICE tự nối lại trước khi có mạng/socket → không ICE restart thừa', async () => {
      const peer = await connected(setup({ network }));
      await loseNetwork(peer);
      peer.deps.onReport('connected');
      online = true;
      fireOnline();
      socket.emit('connect');
      await flush();
      expect(restartOffers()).toHaveLength(0);
      expect(useCallStore.getState().call?.status).toBe('CONNECTED');
    });
  });

  it('callee cần ICE restart → không tự tạo offer (chờ offer của caller)', async () => {
    const c = setup();
    socket.emit(EVENTS.CALL_INVITE, { callId: CALL, callerId: BOB.id, type: 'AUDIO' });
    await c.answer({ audioOnly: false });
    peers[0]?.deps.onNeedIceRestart();
    await flush();
    expect(peers[0]?.updateIceServers).toHaveBeenCalled();
    expect(sent(EVENTS.CALL_OFFER)).toHaveLength(0);
  });

  it('stats() → [] khi chưa có PeerSession; có cuộc gọi → statsSnapshot của PeerSession', async () => {
    const c = setup();
    await expect(c.stats()).resolves.toEqual([]);
    await connected(c);
    await expect(c.stats()).resolves.toEqual([{ id: 'cp', type: 'candidate-pair', timestamp: 1 }]);
  });

  it('devicechange làm mất micro đang dùng → lấy micro mặc định, replaceTrack, toast', async () => {
    const c = setup();
    const peer = await connected(c);
    devices = [{ deviceId: 'builtin', kind: 'audioinput', label: 'Micro tích hợp', groupId: '' } as MediaDeviceInfo];
    const fresh = mkTrack('audio');
    fresh.getSettings = () => ({ deviceId: 'builtin' });
    vi.mocked(deps.getUserMedia).mockResolvedValueOnce(mkStream(fresh));
    devChange?.();
    await flush();
    expect(peer.replaceAudioTrack).toHaveBeenCalledWith(fresh);
    expect(toast).toHaveBeenCalledWith('success', t.calls.deviceSwitched('Micro tích hợp'));
  });

  it('audio không lấy lại được (onFatalMedia) → call:end; video mất → tắt camera', async () => {
    const c = setup();
    const peer = await connected(c);
    peer.deps.onVideoLost();
    expect(useCallStore.getState()).toMatchObject({ camEnabled: false, hasLocalVideo: false });
    peer.deps.onFatalMedia('audio');
    expect(acked(EVENTS.CALL_END)).toEqual([{ callId: CALL, targetUserId: BOB.id }]);
    expect(useCallStore.getState().ended?.text).toBe(t.calls.ended.MEDIA_FAILURE);
  });

  it('bật/tắt micro; networkQuality poor → store', async () => {
    const c = setup();
    const peer = await connected(c);
    c.toggleMic();
    expect(peer.setMicEnabled).toHaveBeenCalledWith(false);
    expect(useCallStore.getState().micEnabled).toBe(false);
    peer.deps.onQuality('poor');
    expect(useCallStore.getState().networkQuality).toBe('poor');
  });

  it('Kết thúc khi CONNECTED → call:end {callId, targetUserId}, thông báo "Cuộc gọi đã kết thúc"', async () => {
    const c = setup();
    await connected(c);
    c.hangup();
    expect(acked(EVENTS.CALL_END)).toEqual([{ callId: CALL, targetUserId: BOB.id }]);
    expect(useCallStore.getState().ended?.text).toBe(t.calls.ended.HANGUP);
    expect(finished).toHaveBeenCalled();
  });
});

describe('thiết bị', () => {
  it('sau khi có media: đếm camera và loa cho nút "Đổi camera" / "Chọn loa"', async () => {
    const c = setup();
    devices = [
      { deviceId: 'a1', kind: 'audioinput', label: 'Micro', groupId: '' },
      { deviceId: 'front', kind: 'videoinput', label: 'Camera trước', groupId: '' },
      { deviceId: 'back', kind: 'videoinput', label: 'Camera sau', groupId: '' },
      { deviceId: 'spk', kind: 'audiooutput', label: 'Loa ngoài', groupId: '' },
    ] as MediaDeviceInfo[];
    inviteOk();
    await c.startCall({ conversationId: CONV, callType: 'VIDEO', peer: BOB });
    await flush();
    expect(useCallStore.getState().cameraCount).toBe(2);
    expect(useCallStore.getState().audioOutputs).toEqual([{ deviceId: 'spk', label: 'Loa ngoài' }]);
  });

  it('"Đổi camera": xin camera facingMode còn lại, replaceTrack video, cập nhật facingMode', async () => {
    const c = setup({
      requestMedia: vi.fn(() => ({
        promise: Promise.resolve({ stream: mkStream(mkTrack('audio'), mkTrack('video')), video: true, warning: null }),
        cancel: vi.fn(),
      })),
    });
    inviteOk();
    await c.startCall({ conversationId: CONV, callType: 'VIDEO', peer: BOB });
    socket.emit(EVENTS.CALL_ACCEPT, { callId: CALL, receiverId: BOB.id });
    await flush();
    const back = mkTrack('video');
    vi.mocked(deps.getUserMedia).mockResolvedValueOnce(mkStream(back));
    expect(useCallStore.getState().facingMode).toBe('user');
    await c.switchCamera();
    expect(deps.getUserMedia).toHaveBeenLastCalledWith({ video: { facingMode: 'environment' } });
    expect(peers[0]?.replaceVideoTrack).toHaveBeenCalledWith(back);
    expect(useCallStore.getState().facingMode).toBe('environment');
  });

  it('"Chọn loa": lưu sinkId để RemoteAudio gọi setSinkId', () => {
    const c = setup();
    c.setSpeaker('spk');
    expect(useCallStore.getState().sinkId).toBe('spk');
  });
});
