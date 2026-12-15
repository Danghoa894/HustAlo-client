import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { vi as t } from '../../i18n/vi';
import { CallControls } from './CallControls';

describe('CallControls (ui_ux_spec.md §3.6, §3.7)', () => {
  const hadSetSinkId = 'setSinkId' in HTMLMediaElement.prototype;

  afterEach(() => {
    if (!hadSetSinkId && 'setSinkId' in HTMLMediaElement.prototype) {
      delete (HTMLMediaElement.prototype as { setSinkId?: unknown }).setSinkId;
    }
  });

  it('hiển thị nút mic, camera, đổi camera, kết thúc và phát đúng callback', () => {
    const onToggleMic = vi.fn();
    const onToggleCam = vi.fn();
    const onSwitchCamera = vi.fn();
    const onEnd = vi.fn();

    render(
      <CallControls
        micEnabled
        camEnabled={false}
        showCamera
        onToggleMic={onToggleMic}
        onToggleCam={onToggleCam}
        onSwitchCamera={onSwitchCamera}
        onEnd={onEnd}
        endKind="hangup"
        captions
      />,
    );

    const micBtn = screen.getByRole('button', { name: t.calls.micOff });
    expect(micBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(micBtn);
    expect(onToggleMic).toHaveBeenCalledTimes(1);

    const camBtn = screen.getByRole('button', { name: t.calls.camOn });
    expect(camBtn).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(camBtn);
    expect(onToggleCam).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: t.calls.switchCamera }));
    expect(onSwitchCamera).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: t.calls.hangup }));
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('ẩn nút camera khi cuộc gọi thoại và hiển thị nút Hủy khi endKind là cancel', () => {
    render(
      <CallControls
        micEnabled={false}
        camEnabled={false}
        showCamera={false}
        onToggleMic={vi.fn()}
        onToggleCam={vi.fn()}
        onEnd={vi.fn()}
        endKind="cancel"
        captions
      />,
    );

    expect(screen.queryByRole('button', { name: t.calls.camOn })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.calls.camOff })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.calls.micOn })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: t.calls.cancelLabel })).toBeInTheDocument();
  });

  it('menu Chọn loa hỗ trợ điều hướng bàn phím ArrowDown/Escape và chọn thiết bị', () => {
    Object.defineProperty(HTMLMediaElement.prototype, 'setSinkId', {
      value: vi.fn(),
      configurable: true,
      writable: true,
    });
    const onSpeaker = vi.fn();

    render(
      <CallControls
        micEnabled
        camEnabled
        showCamera={false}
        onToggleMic={vi.fn()}
        onToggleCam={vi.fn()}
        onEnd={vi.fn()}
        endKind="hangup"
        speakers={[
          { deviceId: 'spk-1', label: 'Loa mặc định' },
          { deviceId: 'spk-2', label: 'Tai nghe Bluetooth' },
        ]}
        sinkId="spk-1"
        onSpeaker={onSpeaker}
      />,
    );

    const trigger = screen.getByRole('button', { name: t.calls.chooseSpeaker });
    fireEvent.click(trigger);

    const menu = screen.getByRole('menu', { name: t.calls.chooseSpeaker });
    const items = screen.getAllByRole('menuitemradio');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveAttribute('aria-checked', 'true');
    expect(items[0]).toHaveFocus();

    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(items[1]).toHaveFocus();

    fireEvent.keyDown(menu, { key: 'Escape' });
    expect(screen.queryByRole('menu', { name: t.calls.chooseSpeaker })).not.toBeInTheDocument();

    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Tai nghe Bluetooth' }));
    expect(onSpeaker).toHaveBeenCalledWith('spk-2');
    expect(screen.queryByRole('menu', { name: t.calls.chooseSpeaker })).not.toBeInTheDocument();
  });
});
