// client/src/lib/theme/theme.ts — lưu và áp dụng chế độ giao diện Theo hệ thống / Sáng / Tối (ui_ux_spec.md §1.5).
export type ThemePreference = 'system' | 'light' | 'dark';
export const THEME_STORAGE_KEY = 'hustalo.theme';

export function readThemePreference(): ThemePreference {
  try {
    const v = localStorage.getItem(THEME_STORAGE_KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

export function applyThemeDom(pref: ThemePreference): void {
  const prefersDark =
    typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const dark = pref === 'dark' || (pref === 'system' && prefersDark);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#1E293B' : '#F7F8FA');
}

export function saveThemePreference(pref: ThemePreference): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, pref);
  } catch {
    // Bỏ qua nếu trình duyệt chặn localStorage (chế độ riêng tư).
  }
  applyThemeDom(pref);
}
