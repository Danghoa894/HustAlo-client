import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { vi as t } from '../../i18n/vi';
import { useAuthStore, type SessionEndReason } from '../../stores/auth.store';
import { SessionModal } from './SessionModal';

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

function mount() {
  render(
    <MemoryRouter initialEntries={['/chats']}>
      <SessionModal />
      <Routes>
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('SessionModal', () => {
  beforeEach(() => {
    useAuthStore.setState({ accessToken: null, sessionEnded: null, bootstrapped: true });
  });

  it('không có lý do → không render', () => {
    mount();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it.each([['TC-AUTH-002', 'EXPIRED', 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.']] as const)(
    '%s %s → thông báo hết phiên',
    (_id, reason: SessionEndReason, text) => {
      useAuthStore.setState({ sessionEnded: reason });
      mount();
      expect(screen.getByRole('dialog')).toHaveTextContent(text);
    },
  );

  it('không đóng bằng Esc; "Đăng nhập lại" → xóa lý do, về /login', () => {
    useAuthStore.setState({ sessionEnded: 'EXPIRED' });
    mount();
    act(() => {
      fireEvent.keyDown(document, { key: 'Escape' });
    });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: t.session.relogin }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(useAuthStore.getState().sessionEnded).toBeNull();
    expect(screen.getByTestId('where').textContent).toBe('/login');
  });
});
