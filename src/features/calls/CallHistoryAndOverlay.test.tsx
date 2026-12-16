import type { CallRecord } from '../../lib/api/contract';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { vi as t } from '../../i18n/vi';
import { useAuthStore } from '../../stores/auth.store';
import { useCallStore, type ActiveCall } from '../../stores/call.store';
import { userMe } from '../../test/fixtures';
import { CallHistoryList } from './CallHistoryList';
import { CallOverlay } from './CallOverlay';
import { callsApi } from './calls.api';

const actionsMock = vi.hoisted(() => ({
  startCall: vi.fn(() => Promise.resolve()),
  callAgain: vi.fn(() => Promise.resolve()),
  retry: vi.fn(() => Promise.resolve()),
  dismiss: vi.fn(),
  accept: vi.fn(() => Promise.resolve()),
  reject: vi.fn(() => Promise.resolve()),
  end: vi.fn(() => Promise.resolve()),
  toggleMic: vi.fn(),
  toggleCam: vi.fn(),
  switchCamera: vi.fn(() => Promise.resolve()),
  setSpeaker: vi.fn(() => Promise.resolve()),
}));

vi.mock('./useCallController', () => ({ useCallActions: () => actionsMock }));
vi.mock('./OutgoingCallScreen', () => ({
  OutgoingCallScreen: ({ call }: { call: ActiveCall }) => <div data-testid="outgoing">{call.peer.displayName}</div>,
}));
vi.mock('./InCallScreen', () => ({
  InCallScreen: ({ call }: { call: ActiveCall }) => <div data-testid="incall">{call.peer.displayName}</div>,
}));
vi.mock('./MediaErrorPanel', () => ({
  MediaErrorPanel: ({ kind, onRetry, onClose }: { kind: string; onRetry: () => void; onClose: () => void }) => (
    <div data-testid="media-error">
      <span>{kind}</span>
      <button type="button" onClick={onRetry}>
        retry
      </button>
      <button type="button" onClick={onClose}>
        close
      </button>
    </div>
  ),
}));

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

const sampleCall = (overrides: Partial<ActiveCall> = {}): ActiveCall => ({
  callId: 'call-1',
  conversationId: 'conv-1',
  callType: 'VIDEO',
  role: 'caller',
  peer: { id: 'u-bob', displayName: 'Bob', avatarUrl: null },
  status: 'RINGING',
  connectedAt: null,
  ...overrides,
});

describe('CallHistoryList và CallOverlay', () => {
  beforeEach(() => {
    useAuthStore.setState({ accessToken: 'tok', user: userMe(), bootstrapped: true });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    useCallStore.getState().reset();
    document.body.style.overflow = '';
    actionsMock.startCall.mockClear();
    actionsMock.callAgain.mockClear();
    actionsMock.retry.mockClear();
    actionsMock.dismiss.mockClear();
  });

  it('CallHistoryList hiển thị trạng thái rỗng khi chưa có cuộc gọi', async () => {
    vi.spyOn(callsApi, 'list').mockResolvedValue([]);
    renderWithQuery(<CallHistoryList />);

    expect(await screen.findByText(t.calls.historyEmpty)).toBeInTheDocument();
  });

  it('CallHistoryList hiển thị cuộc gọi nhỡ, thời lượng cuộc gọi hoàn tất, hủy trước khi nghe; gọi lại đúng peer', async () => {
    const items: CallRecord[] = [
      {
        id: 'rec-1',
        conversationId: 'conv-1',
        callType: 'AUDIO',
        direction: 'INCOMING',
        status: 'MISSED',
        answeredAt: null,
        endedAt: '2026-11-04T09:00:30.000Z',
        durationSec: 0,
        createdAt: '2026-11-04T09:00:00.000Z',
        peer: { id: 'u-alice', username: 'alice', displayName: 'Alice', avatarUrl: null, lastSeenAt: null },
      },
      {
        id: 'rec-2',
        conversationId: 'conv-2',
        callType: 'VIDEO',
        direction: 'OUTGOING',
        status: 'COMPLETED',
        answeredAt: '2026-11-04T08:00:05.000Z',
        endedAt: '2026-11-04T08:02:10.000Z',
        durationSec: 125,
        createdAt: '2026-11-04T08:00:00.000Z',
        peer: { id: 'u-bob', username: 'bob', displayName: 'Bob', avatarUrl: null, lastSeenAt: null },
      },
      {
        id: 'rec-3',
        conversationId: null,
        callType: 'AUDIO',
        direction: 'OUTGOING',
        status: 'COMPLETED',
        answeredAt: null,
        endedAt: '2026-11-04T07:00:10.000Z',
        durationSec: 0,
        createdAt: '2026-11-04T07:00:00.000Z',
        peer: { id: 'u-carol', username: 'carol', displayName: 'Carol', avatarUrl: null, lastSeenAt: null },
      },
    ];
    const list = vi.spyOn(callsApi, 'list').mockResolvedValue(items);
    renderWithQuery(<CallHistoryList />);

    const aliceName = await screen.findByText('Alice');
    expect(list).toHaveBeenCalledWith(userMe().id);
    expect(aliceName).toHaveClass('text-danger');
    expect(screen.getByText('02:05')).toBeInTheDocument();
    expect(screen.getByText(t.calls.outcome.CANCELLED)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: t.calls.callBack('Bob') }));
    expect(actionsMock.startCall).toHaveBeenCalledWith({
      conversationId: 'conv-2',
      callType: 'VIDEO',
      peer: { id: 'u-bob', displayName: 'Bob', avatarUrl: null },
    });
  });

  it('CallOverlay khóa cuộn body khi mở và chuyển màn hình đúng theo trạng thái call/ended/mediaError', async () => {
    const { rerender, unmount } = render(<CallOverlay />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('');

    useCallStore.getState().patch({ call: sampleCall({ status: 'RINGING' }) });
    rerender(<CallOverlay />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByTestId('outgoing')).toHaveTextContent('Bob');
    expect(document.body.style.overflow).toBe('hidden');

    useCallStore.getState().patch({ call: sampleCall({ status: 'CONNECTED' }) });
    rerender(<CallOverlay />);
    expect(screen.getByTestId('incall')).toHaveTextContent('Bob');

    useCallStore.getState().patch({ mediaError: 'PERMISSION_DENIED' });
    rerender(<CallOverlay />);
    expect(screen.getByTestId('media-error')).toHaveTextContent('PERMISSION_DENIED');
    fireEvent.click(screen.getByRole('button', { name: 'retry' }));
    fireEvent.click(screen.getByRole('button', { name: 'close' }));
    expect(actionsMock.retry).toHaveBeenCalledTimes(1);
    expect(actionsMock.dismiss).toHaveBeenCalledTimes(1);

    useCallStore
      .getState()
      .patch({ mediaError: null, ended: { text: 'Không trả lời', retry: true, closeAfterMs: 3_000 } });
    rerender(<CallOverlay />);
    fireEvent.click(screen.getByRole('button', { name: t.calls.callBackButton }));
    await waitFor(() => {
      expect(actionsMock.callAgain).toHaveBeenCalledTimes(1);
    });

    unmount();
    expect(document.body.style.overflow).toBe('');
  });
});
