// Cổng sẵn sàng: event gửi giữa `connect` và `presence:list` phải được giữ lại, không gửi vào lúc server chưa nghe.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EVENTS } from '../api/contract';
import { FakeSocket } from '../../test/fake-socket';
import { READY_FALLBACK_MS, createReadyGate } from './ready';
import type { AppSocket } from './socket';

describe('lib/socket/ready', () => {
  let socket: FakeSocket;
  const gateOf = () => createReadyGate(socket as unknown as AppSocket);
  beforeEach(() => {
    vi.useFakeTimers();
    socket = new FakeSocket();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('giữ tới presence:list rồi gửi đúng thứ tự; đã sẵn sàng thì gửi ngay', () => {
    const gate = gateOf();
    const sent: number[] = [];
    socket.emit('connect');
    gate.whenReady(() => sent.push(1));
    gate.whenReady(() => sent.push(2));
    expect(sent).toEqual([]);
    socket.emit(EVENTS.PRESENCE_LIST, { onlineUserIds: [] });
    expect(sent).toEqual([1, 2]);
    gate.whenReady(() => sent.push(3));
    expect(sent).toEqual([1, 2, 3]);
  });

  it('mất kết nối trước khi sẵn sàng → bỏ hàng đợi; kết nối lại phải chờ presence:list mới', () => {
    const gate = gateOf();
    const run = vi.fn();
    const drop = vi.fn();
    socket.emit('connect');
    gate.whenReady(run, drop);
    socket.emit('disconnect', 'transport close');
    expect(drop).toHaveBeenCalledTimes(1);
    socket.emit('connect');
    socket.emit(EVENTS.PRESENCE_LIST, { onlineUserIds: [] });
    expect(run).not.toHaveBeenCalled();
  });

  it('không có presence:list → vẫn gửi sau READY_FALLBACK_MS; hủy thì không gửi', () => {
    const gate = gateOf();
    const run = vi.fn();
    const cancelled = vi.fn();
    socket.emit('connect');
    gate.whenReady(run);
    gate.whenReady(cancelled)();
    vi.advanceTimersByTime(READY_FALLBACK_MS);
    expect(run).toHaveBeenCalledTimes(1);
    expect(cancelled).not.toHaveBeenCalled();
  });
});
