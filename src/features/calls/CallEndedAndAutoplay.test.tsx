import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { vi as t } from '../../i18n/vi';
import { useCallStore } from '../../stores/call.store';
import { AutoplayUnlockButton } from './AutoplayUnlockButton';
import { CallEndedNotice } from './CallEndedNotice';

const unlockAllMock = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock('./autoplay', () => ({ unlockAll: unlockAllMock }));

describe('CallEndedNotice và AutoplayUnlockButton', () => {
  afterEach(() => {
    useCallStore.getState().reset();
    unlockAllMock.mockClear();
  });

  it('CallEndedNotice hiển thị trạng thái kết thúc và nút Gọi lại khi retry=true', () => {
    const onCallAgain = vi.fn();
    render(
      <CallEndedNotice
        notice={{ text: 'Người nghe đang bận', retry: true, closeAfterMs: 3_000 }}
        onCallAgain={onCallAgain}
      />,
    );

    expect(screen.getByRole('status')).toHaveTextContent('Người nghe đang bận');
    fireEvent.click(screen.getByRole('button', { name: t.calls.callBackButton }));
    expect(onCallAgain).toHaveBeenCalledTimes(1);
  });

  it('CallEndedNotice ẩn nút Gọi lại khi retry=false', () => {
    render(
      <CallEndedNotice
        notice={{ text: 'Cuộc gọi đã kết thúc', retry: false, closeAfterMs: 2_000 }}
        onCallAgain={vi.fn()}
      />,
    );

    expect(screen.getByRole('status')).toHaveTextContent('Cuộc gọi đã kết thúc');
    expect(screen.queryByRole('button', { name: t.calls.callBackButton })).not.toBeInTheDocument();
  });

  it('AutoplayUnlockButton chỉ hiển thị khi autoplayBlocked=true và gọi unlockAll khi bấm', () => {
    const { rerender } = render(<AutoplayUnlockButton />);
    expect(screen.queryByRole('button', { name: t.calls.tapToUnmute })).not.toBeInTheDocument();

    useCallStore.getState().patch({ autoplayBlocked: true });
    rerender(<AutoplayUnlockButton />);

    const btn = screen.getByRole('button', { name: t.calls.tapToUnmute });
    fireEvent.click(btn);
    expect(unlockAllMock).toHaveBeenCalledTimes(1);
  });
});
