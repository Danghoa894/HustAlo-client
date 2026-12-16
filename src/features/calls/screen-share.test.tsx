import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { vi as t } from '../../i18n/vi';
import { PeerSession } from '../../lib/webrtc/peer-session';
import { CallControls } from './CallControls';

function fakeTrack(kind: 'audio' | 'video', id: string) {
  const stop = vi.fn();
  const track = {
    kind,
    id,
    enabled: true,
    onended: null as (() => void) | null,
    stop,
  } as unknown as MediaStreamTrack;
  return { track, stop };
}

function fakeStream(tracks: MediaStreamTrack[]) {
  const list = [...tracks];
  return {
    getTracks: () => [...list],
    getAudioTracks: () => list.filter((x) => x.kind === 'audio'),
    getVideoTracks: () => list.filter((x) => x.kind === 'video'),
    addTrack: vi.fn((tr: MediaStreamTrack) => {
      list.push(tr);
    }),
    removeTrack: vi.fn((tr: MediaStreamTrack) => {
      const i = list.indexOf(tr);
      if (i >= 0) list.splice(i, 1);
    }),
  } as unknown as MediaStream;
}

describe('Chia sẻ màn hình (FR-24 / G7)', () => {
  it('PeerSession.setScreenTrack thay track video bằng màn hình, tự báo onEnded và khôi phục camera khi dừng', async () => {
    const replaceTrack = vi.fn(() => Promise.resolve());
    const senders: RTCRtpSender[] = [];
    const fakePc = {
      addTrack: vi.fn((tr: MediaStreamTrack) => {
        const sender = { track: tr, replaceTrack } as unknown as RTCRtpSender;
        senders.push(sender);
        return sender;
      }),
      getSenders: () => senders,
      addTransceiver: vi.fn(),
      close: vi.fn(),
      getStats: vi.fn(() => Promise.resolve(new Map())),
    } as unknown as RTCPeerConnection;

    const peer = new PeerSession({
      role: 'caller',
      config: { iceServers: [], iceTransportPolicy: 'all' },
      createPeerConnection: () => fakePc,
      onLocalCandidate: vi.fn(),
      onReport: vi.fn(),
      onNeedIceRestart: vi.fn(),
      onRemoteStream: vi.fn(),
      onQuality: vi.fn(),
      onFatalMedia: vi.fn(),
      onVideoLost: vi.fn(),
      reacquire: vi.fn(),
    });

    const audio = fakeTrack('audio', 'a1');
    const cam = fakeTrack('video', 'cam1');
    const local = fakeStream([audio.track, cam.track]);
    peer.addLocalStream(local, { wantVideo: true });

    const scr = fakeTrack('video', 'scr1');
    const onEnded = vi.fn();
    await peer.setScreenTrack(scr.track, onEnded);

    expect(replaceTrack).toHaveBeenCalledWith(scr.track);
    expect(cam.stop).not.toHaveBeenCalled();
    expect(local.getVideoTracks()).toEqual([scr.track]);

    // Trình duyệt bấm "Stop sharing" → kích hoạt callback onEnded
    scr.track.onended?.(new Event('ended'));
    expect(onEnded).toHaveBeenCalledTimes(1);

    // Dừng chia sẻ → dừng screenTrack và khôi phục camera track
    await peer.setScreenTrack(null);
    expect(scr.stop).toHaveBeenCalledTimes(1);
    expect(replaceTrack).toHaveBeenLastCalledWith(cam.track);
    expect(local.getVideoTracks()).toEqual([cam.track]);

    peer.close();
  });

  it('PeerSession.close dừng screenTrack đang chia sẻ nếu người dùng cúp máy giữa chừng', async () => {
    const replaceTrack = vi.fn(() => Promise.resolve());
    const fakePc = {
      addTrack: vi.fn((tr: MediaStreamTrack) => ({ track: tr, replaceTrack }) as unknown as RTCRtpSender),
      getSenders: () => [],
      addTransceiver: vi.fn(),
      close: vi.fn(),
      getStats: vi.fn(() => Promise.resolve(new Map())),
    } as unknown as RTCPeerConnection;

    const peer = new PeerSession({
      role: 'caller',
      config: { iceServers: [], iceTransportPolicy: 'all' },
      createPeerConnection: () => fakePc,
      onLocalCandidate: vi.fn(),
      onReport: vi.fn(),
      onNeedIceRestart: vi.fn(),
      onRemoteStream: vi.fn(),
      onQuality: vi.fn(),
      onFatalMedia: vi.fn(),
      onVideoLost: vi.fn(),
      reacquire: vi.fn(),
    });

    const cam = fakeTrack('video', 'cam1');
    peer.addLocalStream(fakeStream([cam.track]), { wantVideo: true });
    const scr = fakeTrack('video', 'scr2');
    await peer.setScreenTrack(scr.track);

    peer.close();
    expect(scr.stop).toHaveBeenCalledTimes(1);
    expect(cam.stop).toHaveBeenCalledTimes(1);
  });

  it('CallControls hiển thị nút Chia sẻ màn hình / Dừng chia sẻ và gọi onToggleScreenShare', () => {
    const onToggleScreenShare = vi.fn();
    const { rerender } = render(
      <CallControls
        micEnabled
        camEnabled
        showCamera
        onToggleMic={vi.fn()}
        onToggleCam={vi.fn()}
        onEnd={vi.fn()}
        endKind="hangup"
        screenSharing={false}
        onToggleScreenShare={onToggleScreenShare}
      />,
    );

    const startBtn = screen.getByRole('button', { name: t.calls.shareScreen });
    expect(startBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(startBtn);
    expect(onToggleScreenShare).toHaveBeenCalledTimes(1);

    rerender(
      <CallControls
        micEnabled
        camEnabled
        showCamera
        onToggleMic={vi.fn()}
        onToggleCam={vi.fn()}
        onEnd={vi.fn()}
        endKind="hangup"
        screenSharing
        onToggleScreenShare={onToggleScreenShare}
      />,
    );

    const stopBtn = screen.getByRole('button', { name: t.calls.stopShareScreen });
    expect(stopBtn).toHaveAttribute('aria-pressed', 'true');
  });
});
