// client/src/features/calls/call-controller.ts — lõi của useCallController: điều phối PeerSession ↔ socket ↔ call.store.
// Không phụ thuộc React để test bằng socket giả. Giao thức của hustalo-server (sockets/index.ts):
// - Gọi đi: xin media → `call:invite` { receiverId, type, conversationId? } (ACK = CallLog, callId = _id) → RINGING;
//   bên kia `call:accept` → PeerSession caller tạo offer → `call:offer` { targetUserId, callId, sdp }.
//   `call:reject` → REJECTED; `call:busy` → BUSY; server hết 30 s không ai trả lời → `call:end` { status: 'MISSED' }.
// - Gọi đến: `call:invite` { callId, callerId, type, conversationId } → đang bận (có cuộc gọi khác) → tự `call:busy`;
//   ngược lại hiện màn hình gọi đến (tên người gọi lấy qua GET /users/:id). Trả lời → media trước rồi `call:accept`
//   { callId, callerId }; từ chối → `call:reject`.
// - SDP / ICE: server chuyển tiếp nguyên payload kèm fromUserId; `sdp.revision` / `candidate.revision` dùng cho guard
//   của PeerSession (offer cũ, candidate của lượt cũ).
// - Kết thúc: `call:end` { callId, targetUserId } (ACK); nhận `call:end` từ bên kia → đóng cuộc gọi.
// - Mất kết nối ICE: caller (bên duy nhất tạo offer) ICE restart ≤ CALL_MAX_ICE_RESTARTS với credential mới;
//   hết lượt → `call:end` và báo lỗi mạng.
import { vi } from '../../i18n/vi';
import {
  CALL_MAX_ICE_RESTARTS,
  CALL_RING_TIMEOUT_MS,
  CALL_TERMINAL_STATUSES,
  EVENTS,
  type CallSdpSignal,
  type CallType,
  type IceCandidateInit,
  type IceServersResponse,
} from '../../lib/api/contract';
import { MediaError, isAudioDeviceGone, stopStream, type MediaRequest } from '../../lib/webrtc/media';
import type { PeerSession, PeerSessionDeps } from '../../lib/webrtc/peer-session';
import { useCallStore, type ActiveCall, type CallPeer, type EndedNotice } from '../../stores/call.store';
import type { ToastTone } from '../../stores/ui.store';

export type PeerLike = Pick<
  PeerSession,
  | 'addLocalStream'
  | 'createOffer'
  | 'handleOffer'
  | 'handleAnswer'
  | 'addRemoteCandidate'
  | 'updateIceServers'
  | 'setMicEnabled'
  | 'setCamEnabled'
  | 'replaceAudioTrack'
  | 'replaceVideoTrack'
  | 'statsSnapshot'
  | 'close'
> &
  Partial<Pick<PeerSession, 'setScreenTrack'>>;

type Ack = { ok: boolean; data?: unknown; error?: { code: string; message: string } };
type Listener = (...args: never[]) => void;

export interface CallControllerDeps {
  socket: { on(event: string, fn: Listener): unknown; off(event: string, fn: Listener): unknown; connected: boolean };
  /** Event có ACK (call:invite/accept/reject/busy/end). */
  emit: (event: string, payload: unknown) => Promise<Ack>;
  /** Event không ACK (call:offer/answer/ice). */
  send: (event: string, payload: unknown) => void;
  requestMedia: (callType: CallType, opts: { audioOnly?: boolean }) => MediaRequest;
  ice: { get: () => Promise<IceServersResponse>; forRestart: () => Promise<IceServersResponse> };
  createPeer: (deps: PeerSessionDeps) => PeerLike;
  getUserMedia: (c: MediaStreamConstraints) => Promise<MediaStream>;
  getDisplayMedia?: () => Promise<MediaStream>;
  /** Thông tin người gọi (call:invite chỉ có callerId). */
  resolveUser: (userId: string) => Promise<CallPeer>;
  devices?: { enumerate(): Promise<MediaDeviceInfo[]>; onChange(fn: () => void): () => void };
  navigate: (to: string) => void;
  closeOverlay: () => void;
  toast: (tone: ToastTone, text: string) => void;
  /** Cuộc gọi kết thúc (tải lại lịch sử cuộc gọi). */
  onCallFinished?: () => void;
  /** navigator.onLine + sự kiện 'online': ICE restart chờ có mạng lại. Không có → coi như luôn online. */
  network?: { isOnline(): boolean; onOnline(fn: () => void): () => void };
  now?: () => number;
}

const PERMISSION_HINT_MS = 3000;
const RATE_LIMIT_BLOCK_MS = 60_000;

type EndKind = 'HANGUP' | 'REJECTED' | 'MISSED' | 'BUSY' | 'NETWORK_FAILURE' | 'MEDIA_FAILURE' | 'CANCELLED';

/** Thông báo kết thúc theo vai trò; null = đóng ngay không thông báo. */
/** `_id` của CallLog trong ACK call:invite (chuỗi ObjectId). */
function callIdOf(data: unknown): string {
  if (typeof data !== 'object' || data === null) return '';
  const { _id: raw, id } = data as { _id?: unknown; id?: unknown };
  const value = raw ?? id;
  return typeof value === 'string' ? value : '';
}

export function endedNotice(kind: EndKind, role: 'caller' | 'callee'): EndedNotice | null {
  const e = vi.calls.ended;
  switch (kind) {
    case 'REJECTED':
      return role === 'caller' ? { text: e.REJECTED, retry: false, closeAfterMs: 3000 } : null;
    case 'MISSED':
      return role === 'caller' ? { text: e.MISSED, retry: true, closeAfterMs: 4000 } : null;
    case 'BUSY':
      return { text: e.BUSY, retry: false, closeAfterMs: 3000 };
    case 'CANCELLED':
      return null;
    case 'NETWORK_FAILURE':
      return { text: e.NETWORK_FAILURE, retry: true, closeAfterMs: 4000 };
    case 'MEDIA_FAILURE':
      return { text: e.MEDIA_FAILURE, retry: false, closeAfterMs: 4000 };
    default:
      return { text: e.HANGUP, retry: false, closeAfterMs: 2000 };
  }
}

/** ACK lỗi call:invite → chuỗi thông báo. */
function inviteErrorText(code: string): string {
  const map = vi.calls.inviteError as Record<string, string>;
  return map[code] ?? vi.calls.inviteError.SERVICE_UNAVAILABLE;
}

const isTerminal = (s: ActiveCall['status']) => s !== null && CALL_TERMINAL_STATUSES.includes(s);

export function createCallController(deps: CallControllerDeps) {
  const store = () => useCallStore.getState();
  const now = deps.now ?? (() => Date.now());
  let media: MediaRequest | null = null;
  let stream: MediaStream | null = null;
  let audioTrack: MediaStreamTrack | null = null;
  let peer: PeerLike | null = null;
  /**
   * Offer/ICE của caller đến trước khi callee có PeerSession: caller tạo offer ngay khi nhận call:accept, trong khi
   * callee còn chờ ACK call:accept và GET /calls/turn-credentials. Giữ lại rồi xử lý ngay sau createSession.
   */
  let early: { callId: string; offer: CallSdpSignal | null; ice: (IceCandidateInit & { revision: number })[] } | null =
    null;
  let connected = false;
  let iceAttempts = 0;
  let restartPending = false;
  let stopNetwork: (() => void) | null = null;
  let permTimer: ReturnType<typeof setTimeout> | null = null;
  let endTimer: ReturnType<typeof setTimeout> | null = null;
  let ringTimer: ReturnType<typeof setTimeout> | null = null;
  let stopDevices: (() => void) | null = null;

  const callId = () => store().call?.callId ?? null;
  const isMine = (id: string) => callId() === id;

  function clearPermTimer() {
    if (permTimer) clearTimeout(permTimer);
    permTimer = null;
  }

  function clearTimers() {
    clearPermTimer();
    if (endTimer) clearTimeout(endTimer);
    if (ringTimer) clearTimeout(ringTimer);
    endTimer = null;
    ringTimer = null;
  }

  /** Giải phóng media + pc của cuộc gọi hiện tại (stream đến muộn bị hủy). */
  function release() {
    media?.cancel();
    media = null;
    peer?.close();
    peer = null;
    early = null;
    stopStream(stream);
    stream = null;
    audioTrack = null;
    stopDevices?.();
    stopDevices = null;
    connected = false;
    iceAttempts = 0;
    restartPending = false;
    store().patch({ localIceLost: false, remoteVideoStalled: false });
  }

  function closeNow() {
    clearTimers();
    release();
    store().patch({
      call: null,
      ended: null,
      localPhase: 'IDLE',
      waitingPermission: false,
      localStream: null,
      remoteStream: null,
      networkQuality: 'good',
      mediaError: null,
      facingMode: 'user',
    });
    deps.closeOverlay();
  }

  /** Kết thúc cuộc gọi đang diễn ra ở client: trạng thái terminal, giải phóng media, thông báo rồi đóng. */
  function finish(kind: EndKind) {
    const call = store().call;
    if (!call) return;
    const status =
      kind === 'HANGUP' ? 'ENDED' : kind === 'NETWORK_FAILURE' || kind === 'MEDIA_FAILURE' ? 'FAILED' : kind;
    if (call.callId) store().setStatus(call.callId, status);
    deps.onCallFinished?.();
    showEnded(endedNotice(kind, call.role));
  }

  function showEnded(notice: EndedNotice | null) {
    clearTimers();
    release();
    if (!notice) {
      closeNow();
      return;
    }
    store().patch({
      ended: notice,
      localPhase: 'IDLE',
      waitingPermission: false,
      localStream: null,
      remoteStream: null,
    });
    endTimer = setTimeout(closeNow, notice.closeAfterMs);
  }

  /** Gửi call:end cho bên kia (server ghi COMPLETED/thời lượng) rồi kết thúc ở client. */
  function endCall(kind: EndKind) {
    const call = store().call;
    if (!call) return;
    if (call.callId && !isTerminal(call.status)) {
      void deps.emit(EVENTS.CALL_END, { callId: call.callId, targetUserId: call.peer.id }).catch(() => undefined);
    }
    finish(kind);
  }

  function adoptStream(acquired: {
    stream: MediaStream;
    video: boolean;
    warning: 'CAMERA_NOT_FOUND' | 'CAMERA_IN_USE' | null;
  }) {
    stream = acquired.stream;
    audioTrack = acquired.stream.getAudioTracks()[0] ?? null;
    store().patch({
      localStream: acquired.stream,
      hasLocalVideo: acquired.video,
      camEnabled: acquired.video,
      micEnabled: true,
    });
    if (acquired.warning) deps.toast('warning', vi.calls.media[acquired.warning]);
    watchDevices();
    void readDevices();
  }

  /** Sau khi có quyền media mới đọc được nhãn thiết bị: số camera và danh sách loa. */
  async function readDevices() {
    if (!deps.devices) return;
    const list = await deps.devices.enumerate().catch(() => []);
    store().patch({
      cameraCount: list.filter((d) => d.kind === 'videoinput').length,
      audioOutputs: list
        .filter((d) => d.kind === 'audiooutput' && d.deviceId !== 'default')
        .map((d) => ({ deviceId: d.deviceId, label: d.label || d.deviceId })),
    });
  }

  /** Micro đang dùng biến mất → micro mặc định, replaceTrack, toast. */
  function watchDevices() {
    if (!deps.devices || stopDevices) return;
    const devices = deps.devices;
    stopDevices = devices.onChange(() => {
      void (async () => {
        const list = await devices.enumerate();
        if (!isAudioDeviceGone(audioTrack ?? undefined, list)) return;
        const fresh = (await deps.getUserMedia({ audio: true })).getAudioTracks()[0];
        if (!fresh) return;
        await peer?.replaceAudioTrack(fresh);
        audioTrack = fresh;
        const id = fresh.getSettings().deviceId;
        const label = list.find((d) => d.kind === 'audioinput' && d.deviceId === id)?.label || fresh.label;
        deps.toast('success', vi.calls.deviceSwitched(label));
      })().catch(() => undefined);
    });
  }

  async function createSession(role: 'caller' | 'callee'): Promise<PeerLike | null> {
    const call = store().call;
    const local = stream;
    if (!call?.callId || !local) return null;
    const id = call.callId;
    const target = call.peer.id;
    const ice = await deps.ice.get().catch((): IceServersResponse => ({
      iceServers: [],
      iceTransportPolicy: 'all',
      expiresAt: new Date(0).toISOString(),
    }));
    // Cuộc gọi đã kết thúc / đổi media trong lúc chờ credential TURN.
    if (store().call?.callId !== id || stream !== local) return null;
    const session = deps.createPeer({
      role,
      config: { iceServers: ice.iceServers, iceTransportPolicy: ice.iceTransportPolicy },
      onLocalCandidate: (revision: number, candidate: IceCandidateInit) => {
        if (!candidate.candidate) return; // kết thúc gom candidate
        deps.send(EVENTS.CALL_ICE, { targetUserId: target, callId: id, candidate: { ...candidate, revision } });
      },
      onReport: (state) => {
        store().patch({ localIceLost: state !== 'connected' });
        if (state === 'connected') {
          connected = true;
          restartPending = false;
          store().setStatus(id, 'CONNECTED');
        } else if (connected) {
          connected = false; // để resumeRestart chạy được khi có mạng lại
          store().setStatus(id, 'RECONNECTING');
        }
      },
      onNeedIceRestart: () => {
        void restartIce();
      },
      onRemoteStream: (remote) => {
        store().patch({ remoteStream: remote });
      },
      onQuality: (q) => {
        store().patch({ networkQuality: q });
      },
      onFatalMedia: () => {
        endCall('MEDIA_FAILURE');
      },
      onRemoteVideoStalled: (stalled) => {
        store().patch({ remoteVideoStalled: stalled });
      },
      onVideoLost: () => {
        store().patch({ camEnabled: false, hasLocalVideo: false });
      },
      reacquire: async (kind) => {
        const s = await deps.getUserMedia(kind === 'audio' ? { audio: true } : { video: true });
        const track = s.getTracks()[0];
        if (!track) throw new Error('không có track');
        return track;
      },
    });
    session.addLocalStream(local, { wantVideo: call.callType === 'VIDEO' });
    peer = session;
    store().setStatus(id, 'CONNECTING');
    return session;
  }

  async function sendOffer(opts: { iceRestart?: boolean } = {}) {
    const call = store().call;
    if (!peer || !call?.callId) return;
    const offer = await peer.createOffer(opts);
    deps.send(EVENTS.CALL_OFFER, {
      targetUserId: call.peer.id,
      callId: call.callId,
      sdp: { type: 'offer', sdp: offer.sdp, revision: offer.revision },
    });
  }

  /**
   * Mất kết nối ICE: caller tạo offer ICE restart với credential mới; callee chờ offer mới của caller.
   * Hết lượt → kết thúc NETWORK_FAILURE. Đang offline hoặc socket chưa nối lại (offer gửi đi sẽ mất) → hoãn,
   * không tốn lượt, tới khi có mạng và socket connect.
   */
  async function restartIce() {
    const call = store().call;
    if (!peer || !call?.callId) return;
    if (iceAttempts >= CALL_MAX_ICE_RESTARTS) {
      endCall('NETWORK_FAILURE');
      return;
    }
    if (!deps.socket.connected || (deps.network && !deps.network.isOnline())) {
      restartPending = true;
      return;
    }
    restartPending = false;
    iceAttempts += 1;
    const ice = await deps.ice.forRestart().catch(() => null);
    if (ice) peer.updateIceServers({ iceServers: ice.iceServers, iceTransportPolicy: ice.iceTransportPolicy });
    if (call.role === 'caller') await sendOffer({ iceRestart: true });
  }

  function resumeRestart() {
    if (!restartPending || connected) return;
    void restartIce().catch(() => undefined);
  }

  // ---- server → client ----
  const onInvite = (p: { callId: string; callerId: string; type: CallType; conversationId?: string | null }) => {
    if (store().call || store().incoming) {
      // Đang trong cuộc gọi khác → báo bận cho người gọi.
      void deps.emit(EVENTS.CALL_BUSY, { callId: p.callId, callerId: p.callerId }).catch(() => undefined);
      return;
    }
    const ringExpiresAt = new Date(now() + CALL_RING_TIMEOUT_MS).toISOString();
    const base = {
      callId: p.callId,
      conversationId: p.conversationId ?? null,
      callType: p.type === 'VIDEO' ? ('VIDEO' as const) : ('AUDIO' as const),
      ringExpiresAt,
    };
    store().patch({
      incoming: { ...base, caller: { id: p.callerId, displayName: vi.calls.unknownCaller, avatarUrl: null } },
    });
    void deps
      .resolveUser(p.callerId)
      .then((caller) => {
        if (store().incoming?.callId === p.callId) store().patch({ incoming: { ...base, caller } });
      })
      .catch(() => undefined);
  };

  const onAccept = (p: { callId: string }) => {
    const call = store().call;
    if (!call || call.callId !== p.callId || call.role !== 'caller' || peer) return;
    if (ringTimer) clearTimeout(ringTimer);
    ringTimer = null;
    store().setStatus(p.callId, 'ACCEPTED');
    void (async () => {
      await createSession('caller');
      await sendOffer();
    })().catch(() => {
      endCall('MEDIA_FAILURE');
    });
  };

  const onReject = (p: { callId: string }) => {
    if (isMine(p.callId)) finish('REJECTED');
  };

  const onBusy = (p: { callId: string }) => {
    if (isMine(p.callId)) finish('BUSY');
  };

  const onEnd = (p: { callId: string; status?: string }) => {
    const inc = store().incoming;
    if (inc && inc.callId === p.callId) {
      media?.cancel();
      media = null;
      store().patch({ incoming: null, localPhase: store().call ? store().localPhase : 'IDLE' });
      deps.toast('call', vi.calls.missedFrom(inc.caller.displayName));
      deps.onCallFinished?.();
      return;
    }
    const call = store().call;
    if (!call || call.callId !== p.callId || isTerminal(call.status)) return;
    if (p.status === 'MISSED') finish('MISSED');
    else finish(call.status === 'CONNECTED' || call.status === 'RECONNECTING' || peer ? 'HANGUP' : 'CANCELLED');
  };

  /** Tín hiệu của cuộc gọi đang trả lời mà PeerSession chưa sẵn sàng → giữ lại (xem `early`). */
  const holdEarly = (id: string): typeof early => {
    if (peer) return null;
    const answering = store().incoming?.callId === id || (isMine(id) && store().call?.role === 'callee');
    if (!answering) return null;
    if (early?.callId !== id) early = { callId: id, offer: null, ice: [] };
    return early;
  };

  /** Sau createSession('callee'): xử lý offer rồi ICE đã đến sớm. */
  function flushEarly() {
    const pending = early;
    early = null;
    if (!pending || !peer || !isMine(pending.callId)) return;
    if (pending.offer) onOffer(pending.offer);
    for (const candidate of pending.ice) onIce({ callId: pending.callId, candidate });
  }

  const onOffer = (p: CallSdpSignal) => {
    const held = holdEarly(p.callId);
    if (held) {
      held.offer = p;
      return;
    }
    const call = store().call;
    if (!call || !isMine(p.callId) || !peer) return;
    const target = call.peer.id;
    const id = p.callId;
    void peer
      .handleOffer(p.sdp.revision, p.sdp.sdp)
      .then((ans) => {
        if (ans) {
          deps.send(EVENTS.CALL_ANSWER, {
            targetUserId: target,
            callId: id,
            sdp: { type: 'answer', sdp: ans.sdp, revision: ans.revision },
          });
        }
      })
      .catch(() => undefined);
  };

  const onAnswer = (p: CallSdpSignal) => {
    if (!isMine(p.callId) || !peer) return;
    void peer.handleAnswer(p.sdp.revision, p.sdp.sdp).catch(() => undefined);
  };

  const onIce = (p: { callId: string; candidate: IceCandidateInit & { revision: number } }) => {
    const held = holdEarly(p.callId);
    if (held) {
      held.ice.push(p.candidate);
      return;
    }
    if (!isMine(p.callId) || !peer) return;
    const { revision, ...candidate } = p.candidate;
    void peer.addRemoteCandidate(revision, candidate).catch(() => undefined);
  };

  const handlers: [string, Listener][] = [
    [EVENTS.CALL_INVITE, onInvite],
    [EVENTS.CALL_ACCEPT, onAccept],
    [EVENTS.CALL_REJECT, onReject],
    [EVENTS.CALL_BUSY, onBusy],
    [EVENTS.CALL_END, onEnd],
    [EVENTS.CALL_OFFER, onOffer],
    [EVENTS.CALL_ANSWER, onAnswer],
    [EVENTS.CALL_ICE, onIce],
    ['connect', resumeRestart],
  ];

  return {
    start() {
      for (const [ev, fn] of handlers) deps.socket.on(ev, fn);
      stopNetwork = deps.network?.onOnline(resumeRestart) ?? null;
    },

    stop() {
      for (const [ev, fn] of handlers) deps.socket.off(ev, fn);
      stopNetwork?.();
      stopNetwork = null;
      clearTimers();
      release();
    },

    /** getStats của cuộc gọi hiện tại cho window.__hustaloCallStats (chỉ bản dev); chưa có PeerSession → []. */
    stats(): Promise<RTCStats[]> {
      return peer ? peer.statsSnapshot() : Promise.resolve([]);
    },

    /** Bấm gọi (ChatHeader, lịch sử cuộc gọi). */
    async startCall(input: { conversationId: string | null; callType: CallType; peer: CallPeer }): Promise<void> {
      const blocked = store().callBlockedUntil;
      if (store().call || store().incoming || (blocked !== null && now() < blocked)) return;
      const call: ActiveCall = {
        callId: null,
        conversationId: input.conversationId,
        callType: input.callType,
        role: 'caller',
        peer: input.peer,
        status: null,
        connectedAt: null,
      };
      store().patch({ call, localPhase: 'PREPARING_MEDIA', waitingPermission: false, mediaError: null, ended: null });
      permTimer = setTimeout(() => {
        store().patch({ waitingPermission: true });
      }, PERMISSION_HINT_MS);
      const req = deps.requestMedia(input.callType, { audioOnly: false });
      media = req;
      let acquired;
      try {
        acquired = await req.promise;
      } catch (err) {
        clearPermTimer();
        if (media !== req) return; // đã hủy
        const kind = err instanceof MediaError ? err.kind : 'MIC_IN_USE';
        if (kind === 'ABORTED') return;
        media = null;
        store().patch({ mediaError: kind, localPhase: 'IDLE', waitingPermission: false });
        return;
      }
      clearPermTimer();
      if (media !== req || !store().call) {
        stopStream(acquired.stream);
        return;
      }
      // Có media: chờ ACK call:invite → "Đang gọi…".
      store().patch({ waitingPermission: false, localPhase: 'IN_CALL' });
      adoptStream(acquired);

      const res = await deps
        .emit(EVENTS.CALL_INVITE, {
          receiverId: input.peer.id,
          type: input.callType,
          ...(input.conversationId ? { conversationId: input.conversationId } : {}),
        })
        .catch((): Ack => ({ ok: false, error: { code: 'SERVICE_UNAVAILABLE', message: '' } }));
      if (!store().call) {
        // Đã hủy trong lúc chờ ACK: server vẫn đã tạo cuộc gọi và đang đổ chuông bên kia → kết thúc nó.
        const createdId = res.ok ? callIdOf(res.data) : '';
        if (createdId) {
          void deps.emit(EVENTS.CALL_END, { callId: createdId, targetUserId: input.peer.id }).catch(() => undefined);
        }
        return;
      }
      if (!res.ok) {
        const code = res.error?.code ?? 'SERVICE_UNAVAILABLE';
        if (code === 'RATE_LIMITED') store().patch({ callBlockedUntil: now() + RATE_LIMIT_BLOCK_MS });
        showEnded({ text: inviteErrorText(code), retry: false, closeAfterMs: 3000 });
        return;
      }
      const id = callIdOf(res.data);
      store().patch({ call: { ...call, callId: id, status: 'RINGING' }, localPhase: 'IN_CALL' });
      // Dự phòng khi không nhận được call:end MISSED của server (mất kết nối): tự kết thúc sau thời gian đổ chuông.
      ringTimer = setTimeout(() => {
        ringTimer = null;
        const c = store().call;
        if (c?.callId === id && c.status === 'RINGING') endCall('MISSED');
      }, CALL_RING_TIMEOUT_MS + 5000);
      deps.navigate(`/call/${id}`);
    },

    /** "Trả lời" / "Trả lời bằng âm thanh". */
    async answer(opts: { audioOnly: boolean }): Promise<void> {
      const inc = store().incoming;
      if (!inc) return;
      store().patch({ localPhase: 'PREPARING_MEDIA', mediaError: null });
      const req = deps.requestMedia(inc.callType, { audioOnly: opts.audioOnly });
      media = req;
      let acquired;
      try {
        acquired = await req.promise;
      } catch (err) {
        const kind = err instanceof MediaError ? err.kind : 'MIC_IN_USE';
        if (kind === 'ABORTED') return;
        media = null;
        await deps.emit(EVENTS.CALL_REJECT, { callId: inc.callId, callerId: inc.caller.id }).catch(() => undefined);
        store().patch({ incoming: null, mediaError: kind, localPhase: 'IDLE' });
        return;
      }
      if (media !== req || store().incoming?.callId !== inc.callId) {
        stopStream(acquired.stream);
        return;
      }
      const res = await deps
        .emit(EVENTS.CALL_ACCEPT, { callId: inc.callId, callerId: inc.caller.id })
        .catch((): Ack => ({ ok: false, error: { code: 'SERVICE_UNAVAILABLE', message: '' } }));
      if (!res.ok) {
        stopStream(acquired.stream);
        media = null;
        early = null;
        store().patch({ incoming: null, localPhase: 'IDLE' });
        deps.toast('call', vi.calls.ended.HANGUP);
        return;
      }
      store().patch({
        incoming: null,
        localPhase: 'IN_CALL',
        call: {
          callId: inc.callId,
          conversationId: inc.conversationId,
          callType: inc.callType,
          role: 'callee',
          peer: inc.caller,
          status: 'ACCEPTED',
          connectedAt: null,
        },
      });
      adoptStream(acquired);
      await createSession('callee');
      flushEarly();
      deps.navigate(`/call/${inc.callId}`);
    },

    /** "Từ chối": luôn đóng màn hình gọi đến. */
    async reject(): Promise<void> {
      const inc = store().incoming;
      if (!inc) return;
      media?.cancel();
      media = null;
      early = null;
      store().patch({ incoming: null, localPhase: store().call ? store().localPhase : 'IDLE', mediaError: null });
      await deps.emit(EVENTS.CALL_REJECT, { callId: inc.callId, callerId: inc.caller.id }).catch(() => undefined);
      deps.onCallFinished?.();
    },

    /** "Hủy" / "Kết thúc": chưa có callId (đang xin media) → đóng; còn lại → call:end. */
    hangup(): void {
      const call = store().call;
      if (!call) return;
      if (!call.callId) {
        closeNow();
        return;
      }
      endCall(call.role === 'caller' && call.status === 'RINGING' ? 'CANCELLED' : 'HANGUP');
    },

    toggleMic(): void {
      const on = !store().micEnabled;
      peer?.setMicEnabled(on);
      for (const t of stream?.getAudioTracks() ?? []) t.enabled = on;
      store().patch({ micEnabled: on });
    },

    toggleCam(): void {
      if (!store().hasLocalVideo) return;
      const on = !store().camEnabled;
      if (peer) void peer.setCamEnabled(on).catch(() => undefined);
      else for (const t of stream?.getVideoTracks() ?? []) t.enabled = on;
      store().patch({ camEnabled: on });
    },

    /** "Đổi camera": camera trước ↔ sau (facingMode); mirror chỉ với camera trước. */
    async switchCamera(): Promise<void> {
      if (!store().hasLocalVideo) return;
      const next = store().facingMode === 'user' ? 'environment' : 'user';
      const fresh = (await deps.getUserMedia({ video: { facingMode: next } })).getVideoTracks()[0];
      if (!fresh) return;
      fresh.enabled = store().camEnabled;
      if (peer) await peer.replaceVideoTrack(fresh);
      else if (stream) {
        // Chưa có PeerSession (đang đổ chuông): tự thay track trong stream cục bộ.
        for (const old of stream.getVideoTracks()) {
          stream.removeTrack(old);
          old.stop();
        }
        stream.addTrack(fresh);
      }
      store().patch({ facingMode: next, localStream: stream });
    },

    /** Chia sẻ màn hình (FR-24 / G7): thay track video bằng getDisplayMedia và tự khôi phục camera khi dừng. */
    async toggleScreenShare(): Promise<void> {
      const call = store().call;
      if (!call || call.callType !== 'VIDEO' || !peer?.setScreenTrack) return;
      const stopSharing = async () => {
        if (!store().screenSharing) return;
        await peer?.setScreenTrack?.(null);
        store().patch({ screenSharing: false, localStream: stream });
      };
      if (store().screenSharing) {
        await stopSharing();
        return;
      }
      if (!deps.getDisplayMedia) return;
      let display: MediaStream;
      try {
        display = await deps.getDisplayMedia();
      } catch {
        // Người dùng bấm Hủy hộp thoại chọn màn hình hoặc từ chối quyền → giữ nguyên cuộc gọi.
        return;
      }
      const screenTrack = display.getVideoTracks()[0];
      if (!screenTrack) {
        for (const t of display.getTracks()) t.stop();
        return;
      }
      await peer.setScreenTrack(screenTrack, () => {
        void stopSharing();
      });
      store().patch({ screenSharing: true, localStream: stream });
    },

    /** "Chọn loa": RemoteAudio gọi setSinkId với thiết bị này. */
    setSpeaker(deviceId: string): void {
      store().patch({ sinkId: deviceId });
    },

    /** "Thử lại" ở MediaErrorPanel phía người gọi (micro chưa có / đang bận): xin media lại. */
    async retry(): Promise<void> {
      const call = store().call;
      if (!call || call.callId) return;
      store().patch({ call: null, mediaError: null });
      await this.startCall({ conversationId: call.conversationId, callType: call.callType, peer: call.peer });
    },

    /** "Gọi lại" ở CallEndedNotice. */
    async callAgain(): Promise<void> {
      const call = store().call;
      if (!call) return;
      closeNow();
      await this.startCall({ conversationId: call.conversationId, callType: call.callType, peer: call.peer });
    },

    /** Đóng MediaErrorPanel / CallEndedNotice bằng tay. */
    dismiss(): void {
      if (store().call) closeNow();
      else store().patch({ mediaError: null, localPhase: 'IDLE' });
    },
  };
}

export type CallController = ReturnType<typeof createCallController>;
