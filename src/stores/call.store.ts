// client/src/stores/call.store.ts — S.call: `status` là máy trạng thái cục bộ (server không phát trạng thái cuộc gọi,
// chỉ chuyển tiếp call:invite/accept/reject/busy/offer/answer/ice/end), `localPhase` (PREPARING_MEDIA trước khi có
// callId), cờ media, networkQuality, thông báo kết thúc. Một tab tối đa một cuộc gọi đến và một cuộc gọi đang diễn ra.
import type { CallLocalPhase, CallStatus, CallType } from '../lib/api/contract';
import { create } from 'zustand';
import type { MediaErrorKind } from '../lib/webrtc/media';
import type { NetworkQuality } from '../lib/webrtc/peer-session';

export interface CallPeer {
  id: string;
  displayName: string;
  avatarUrl: string | null;
}

export interface IncomingCall {
  callId: string;
  conversationId: string | null;
  callType: CallType;
  caller: CallPeer;
  /** Giờ (ước lượng giờ server) server tự kết thúc cuộc gọi là nhỡ (30 s sau call:invite). */
  ringExpiresAt: string;
}

export interface ActiveCall {
  callId: string | null; // null khi còn PREPARING_MEDIA
  conversationId: string | null;
  callType: CallType;
  role: 'caller' | 'callee';
  peer: CallPeer;
  status: CallStatus | null;
  connectedAt: string | null;
}

export interface EndedNotice {
  text: string;
  retry: boolean;
  closeAfterMs: number;
}

interface CallStoreState {
  incoming: IncomingCall | null;
  call: ActiveCall | null;
  localPhase: CallLocalPhase;
  waitingPermission: boolean;
  micEnabled: boolean;
  camEnabled: boolean;
  hasLocalVideo: boolean;
  screenSharing: boolean;
  networkQuality: NetworkQuality;
  /** PeerSession báo mất ICE (disconnected/failed) — hiện "Đang kết nối lại…". */
  localIceLost: boolean;
  /** VIDEO: bên kia không gửi khung hình mới ≥ REMOTE_VIDEO_STALL_MS (tắt camera) → RemoteVideo hiện avatar. */
  remoteVideoStalled: boolean;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  mediaError: MediaErrorKind | null;
  ended: EndedNotice | null;
  autoplayBlocked: boolean;
  /** ACK RATE_LIMITED → nút gọi disabled tới thời điểm này (ms). */
  callBlockedUntil: number | null;
  /** Số camera (≥ 2 → nút "Đổi camera") và loa (setSinkId → "Chọn loa"), đọc sau khi đã có quyền media. */
  cameraCount: number;
  audioOutputs: { deviceId: string; label: string }[];
  sinkId: string | null;
  facingMode: 'user' | 'environment';
  patch: (p: Partial<Omit<CallStoreState, 'patch' | 'setStatus' | 'reset'>>) => void;
  /** Đổi status cuộc gọi đang diễn ra (đúng callId); CONNECTED lần đầu ghi connectedAt. */
  setStatus: (callId: string, status: CallStatus) => void;
  reset: () => void;
}

const initial = {
  incoming: null,
  call: null,
  localPhase: 'IDLE' as CallLocalPhase,
  waitingPermission: false,
  micEnabled: true,
  camEnabled: true,
  hasLocalVideo: false,
  screenSharing: false,
  networkQuality: 'good' as NetworkQuality,
  localIceLost: false,
  remoteVideoStalled: false,
  localStream: null,
  remoteStream: null,
  mediaError: null,
  ended: null,
  autoplayBlocked: false,
  callBlockedUntil: null as number | null,
  cameraCount: 0,
  audioOutputs: [] as { deviceId: string; label: string }[],
  sinkId: null as string | null,
  facingMode: 'user' as 'user' | 'environment',
};

export const useCallStore = create<CallStoreState>((set, get) => ({
  ...initial,
  patch: (p) => {
    set(p);
  },
  setStatus: (callId, status) => {
    const call = get().call;
    if (!call || call.callId !== callId) return;
    set({
      call: {
        ...call,
        status,
        connectedAt: status === 'CONNECTED' && !call.connectedAt ? new Date().toISOString() : call.connectedAt,
      },
    });
  },
  reset: () => {
    set(initial);
  },
}));
