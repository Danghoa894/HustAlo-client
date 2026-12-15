import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { vi as t } from '../../i18n/vi';
import { useAuthStore } from '../../stores/auth.store';
import { useUiStore } from '../../stores/ui.store';
import { userMe } from '../../test/fixtures';
import { authApi } from '../auth/auth.api';
import { PrivacySection } from './PrivacySection';

const resubscribeMock = vi.hoisted(() => vi.fn());
vi.mock('../presence/presence-runtime', () => ({ resubscribePresence: resubscribeMock }));

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('PrivacySection (ui_ux_spec.md §3.8, FR-USER-004)', () => {
  beforeEach(() => {
    useAuthStore.setState({ accessToken: 'tok', user: userMe(), bootstrapped: true, sessionEnded: null });
    useUiStore.setState({ toasts: [] });
    resubscribeMock.mockClear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('tắt switch gọi PATCH /users/me, cập nhật store, hiện toast và gọi resubscribePresence', async () => {
    const updated = { ...userMe(), privacy: { showLastSeen: false } };
    const updateSpy = vi.spyOn(authApi, 'updateMe').mockResolvedValue(updated);

    renderWithQuery(<PrivacySection />);
    const toggle = screen.getByRole('switch');
    expect(toggle).toBeChecked();

    fireEvent.click(toggle);

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith({ privacy: { showLastSeen: false } });
    });
    expect(useAuthStore.getState().user?.privacy.showLastSeen).toBe(false);
    expect(useUiStore.getState().toasts[0]).toMatchObject({ tone: 'success', text: t.settings.saved });
    expect(resubscribeMock).toHaveBeenCalledTimes(1);
  });

  it('khi API lỗi thì hoàn nguyên trạng thái switch và hiện toast lỗi', async () => {
    vi.spyOn(authApi, 'updateMe').mockRejectedValue(new TypeError('Failed to fetch'));

    renderWithQuery(<PrivacySection />);
    const toggle = screen.getByRole('switch');
    expect(toggle).toBeChecked();

    fireEvent.click(toggle);

    await waitFor(() => {
      expect(toggle).toBeChecked();
    });
    expect(useUiStore.getState().toasts[0]?.tone).toBe('error');
    expect(resubscribeMock).not.toHaveBeenCalled();
  });
});
