import { ACCESS_TOKEN_REFRESH_SKEW_S } from '../../lib/api/contract';
import { act, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../../stores/auth.store';
import { fakeJwt } from '../../test/fixtures';
import { FakeSocket } from '../../test/fake-socket';

const fake = vi.hoisted(() => ({ socket: null as unknown as FakeSocket }));
vi.mock('../../lib/socket/socket', async () => {
  const { FakeSocket: Fake } = await import('../../test/fake-socket');
  fake.socket = new Fake();
  return { socket: fake.socket, bindConnectionState: () => () => undefined };
});
const refreshMock = vi.hoisted(() => vi.fn<() => Promise<string | null>>());
vi.mock('../../lib/api/refresh', () => ({ refreshAccessToken: refreshMock }));

const { useSessionLifecycle } = await import('./useSessionLifecycle');

function Probe() {
  useSessionLifecycle();
  const loc = useLocation();
  return <p data-testid="where">{loc.pathname}</p>;
}

function mount(path = '/chats') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="*" element={<Probe />} />
      </Routes>
    </MemoryRouter>,
  );
}

const where = () => screen.getByTestId('where').textContent;
/** Đăng nhập với JWT giả hạn ttlMs; trả token (khác nhau mỗi lần vì `sub` khác). */
const login = (sub = 'a', ttlMs = 15 * 60_000): string => {
  const token = fakeJwt(ttlMs, sub);
  act(() => {
    useAuthStore.getState().setSession({ accessToken: token, refreshToken: `r-${sub}` });
  });
  return token;
};
const flush = () =>
  act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });

describe('features/auth/useSessionLifecycle', () => {
  beforeEach(() => {
    useAuthStore.setState({ accessToken: null, expiresAt: null, user: null, bootstrapped: true, sessionEnded: null });
    refreshMock.mockReset();
    fake.socket.connect.mockClear();
    fake.socket.disconnect.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  it('có phiên → socket.connect(); token đổi → disconnect + connect lại với token mới; hết phiên → disconnect', () => {
    mount();
    login('a');
    expect(fake.socket.connect).toHaveBeenCalledTimes(1);
    login('b');
    expect(fake.socket.disconnect).toHaveBeenCalledTimes(1);
    expect(fake.socket.connect).toHaveBeenCalledTimes(2);
    act(() => {
      useAuthStore.getState().clearSession();
    });
    expect(fake.socket.disconnect).toHaveBeenCalledTimes(2);
  });

  it(`refresh chủ động trước exp ${ACCESS_TOKEN_REFRESH_SKEW_S} s (ACCESS_TOKEN_REFRESH_SKEW_S)`, () => {
    vi.useFakeTimers();
    refreshMock.mockResolvedValue('next');
    mount();
    login('a', 5 * 60_000);
    // exp của JWT tính theo giây → lấy mốc từ store thay vì tự cộng ms.
    const due = (useAuthStore.getState().expiresAt ?? 0) - ACCESS_TOKEN_REFRESH_SKEW_S * 1000 - Date.now();
    vi.advanceTimersByTime(due - 1);
    expect(refreshMock).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2);
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });

  it('TC-AUTH-002 connect_error INVALID_ACCESS_TOKEN → refresh rồi connect lại với token mới', async () => {
    refreshMock.mockImplementation(() => {
      useAuthStore.getState().setSession({ accessToken: fakeJwt(15 * 60_000, 'fresh'), refreshToken: 'r2' });
      return Promise.resolve('fresh');
    });
    mount();
    login('a');
    fake.socket.connect.mockClear();
    act(() => {
      fake.socket.emit('connect_error', new Error('INVALID_ACCESS_TOKEN'));
    });
    await flush();
    expect(refreshMock).toHaveBeenCalledTimes(1);
    expect(fake.socket.connect).toHaveBeenCalled();
    expect(useAuthStore.getState().sessionEnded).toBeNull();
  });

  it('TC-AUTH-002 connect_error + refresh 401 → SessionModal EXPIRED, xóa phiên', async () => {
    refreshMock.mockResolvedValue(null);
    mount();
    login('a');
    act(() => {
      fake.socket.emit('connect_error', new Error('INVALID_ACCESS_TOKEN'));
    });
    await flush();
    expect(useAuthStore.getState().sessionEnded).toBe('EXPIRED');
    expect(useAuthStore.getState().accessToken).toBeNull();
  });

  it('connect_error lặp lại với cùng token đã thử phục hồi → EXPIRED, không refresh vô hạn', async () => {
    refreshMock.mockResolvedValue('same');
    mount();
    login('a');
    act(() => {
      fake.socket.emit('connect_error', new Error('AUTH_REQUIRED'));
    });
    await flush();
    act(() => {
      fake.socket.emit('connect_error', new Error('AUTH_REQUIRED'));
    });
    expect(refreshMock).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState().sessionEnded).toBe('EXPIRED');
  });

  it('connect_error không phải lỗi xác thực (mất mạng) → không refresh', async () => {
    mount();
    login('a');
    act(() => {
      fake.socket.emit('connect_error', new Error('xhr poll error'));
    });
    await flush();
    expect(refreshMock).not.toHaveBeenCalled();
  });

  it('gỡ listener khi unmount', () => {
    const { unmount } = mount();
    expect(fake.socket.listenerCount('connect_error')).toBe(1);
    unmount();
    expect(fake.socket.listenerCount('connect_error')).toBe(0);
    expect(fake.socket.listenerCount('disconnect')).toBe(0);
  });
});
