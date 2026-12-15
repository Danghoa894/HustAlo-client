import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { vi as t } from '../../i18n/vi';
import { usersApi } from '../users/users.api';
import { BlockedSection } from './BlockedSection';

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('BlockedSection (ui_ux_spec.md §3.8, FR-USER-004)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('hiển thị thông báo rỗng khi chưa chặn ai', async () => {
    vi.spyOn(usersApi, 'blocked').mockResolvedValue({ items: [] });
    renderWithQuery(<BlockedSection />);

    expect(await screen.findByText(t.settings.blockedEmpty)).toBeInTheDocument();
  });

  it('liệt kê người đã chặn và gọi unblock khi bấm nút Bỏ chặn', async () => {
    vi.spyOn(usersApi, 'blocked').mockResolvedValue({
      items: [{ id: 'u-bob', username: 'bob', displayName: 'Bob', avatarUrl: null }],
    });
    const unblockSpy = vi.spyOn(usersApi, 'unblock').mockResolvedValue(undefined);
    renderWithQuery(<BlockedSection />);

    expect(await screen.findByText('Bob')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: t.chat.unblock }));

    await waitFor(() => {
      expect(unblockSpy).toHaveBeenCalledWith('u-bob');
    });
  });
});
