import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { THEME_STORAGE_KEY } from '../../lib/theme/theme';
import { vi as t } from '../../i18n/vi';
import { useAuthStore } from '../../stores/auth.store';
import { jsonResponse, userMe } from '../../test/fixtures';
import { renderPage } from '../../test/render';
import { SettingsPage } from './SettingsPage';
import { ThemeSection } from './ThemeSection';

describe('ThemeSection (ui_ux_spec.md §1.5, §2, §3.8)', () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.theme;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    delete document.documentElement.dataset.theme;
  });

  it('mặc định chọn "Theo hệ thống", đổi sang "Tối" và "Sáng" sẽ lưu localStorage và cập nhật data-theme', () => {
    render(<ThemeSection />);

    const systemRadio = screen.getByRole('radio', { name: t.settings.theme.options.system });
    const lightRadio = screen.getByRole('radio', { name: t.settings.theme.options.light });
    const darkRadio = screen.getByRole('radio', { name: t.settings.theme.options.dark });

    expect(systemRadio).toBeChecked();

    fireEvent.click(darkRadio);
    expect(darkRadio).toBeChecked();
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');

    fireEvent.click(lightRadio);
    expect(lightRadio).toBeChecked();
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('chọn "Theo hệ thống" áp dụng dark khi matchMedia prefers-color-scheme: dark trả về true', () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    localStorage.setItem(THEME_STORAGE_KEY, 'light');

    render(<ThemeSection />);
    fireEvent.click(screen.getByRole('radio', { name: t.settings.theme.options.system }));

    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('system');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('route /settings/theme hiển thị mục Giao diện đang mở trong SettingsPage', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(jsonResponse(200, userMe()))),
    );
    useAuthStore.setState({ accessToken: 'tok', user: userMe(), bootstrapped: true, sessionEnded: null });

    renderPage(<SettingsPage />, { path: '/settings/:section', at: '/settings/theme' });

    expect(screen.getByRole('link', { name: t.settings.sections.theme })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('heading', { name: t.settings.theme.title, level: 2 })).toBeInTheDocument();
  });
});
