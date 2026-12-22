// client/src/lib/theme/theme.ts — lưu và áp dụng chế độ Sáng/Tối, màu chủ đạo (Accent) và cỡ chữ tin nhắn.
export type ThemePreference = 'system' | 'light' | 'dark';
export type AccentColor = 'blue' | 'violet' | 'emerald' | 'rose' | 'amber';
export type FontSizePreference = 'sm' | 'md' | 'lg';

export const THEME_STORAGE_KEY = 'hustalo.theme';
export const ACCENT_STORAGE_KEY = 'hustalo.accent';
export const FONT_SIZE_STORAGE_KEY = 'hustalo.fontSize';

export const ACCENT_COLORS: readonly AccentColor[] = ['blue', 'violet', 'emerald', 'rose', 'amber'];
export const FONT_SIZE_OPTIONS: readonly FontSizePreference[] = ['sm', 'md', 'lg'];

const ACCENT_TOKENS: Record<
  AccentColor,
  { light: [string, string, string]; dark: [string, string, string]; swatch: string }
> = {
  blue: {
    light: ['0 104 255', '0 86 214', '0 104 255'],
    dark: ['76 154 255', '110 174 255', '29 78 216'],
    swatch: '#0068ff',
  },
  violet: {
    light: ['124 58 237', '109 40 217', '124 58 237'],
    dark: ['167 139 250', '196 181 253', '109 40 217'],
    swatch: '#7c3aed',
  },
  emerald: {
    light: ['5 150 105', '4 120 87', '5 150 105'],
    dark: ['52 211 153', '110 231 183', '4 120 87'],
    swatch: '#059669',
  },
  rose: {
    light: ['225 29 72', '190 18 60', '225 29 72'],
    dark: ['251 113 133', '253 164 175', '190 18 60'],
    swatch: '#e11d48',
  },
  amber: {
    light: ['217 119 6', '180 83 9', '217 119 6'],
    dark: ['251 191 36', '252 211 77', '180 83 9'],
    swatch: '#d97706',
  },
};

export function accentSwatch(accent: AccentColor): string {
  return ACCENT_TOKENS[accent].swatch;
}

export function readThemePreference(): ThemePreference {
  try {
    const v = localStorage.getItem(THEME_STORAGE_KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

export function readAccentPreference(): AccentColor {
  try {
    const v = localStorage.getItem(ACCENT_STORAGE_KEY);
    return ACCENT_COLORS.includes(v as AccentColor) ? (v as AccentColor) : 'blue';
  } catch {
    return 'blue';
  }
}

export function readFontSizePreference(): FontSizePreference {
  try {
    const v = localStorage.getItem(FONT_SIZE_STORAGE_KEY);
    return v === 'sm' || v === 'lg' ? v : 'md';
  } catch {
    return 'md';
  }
}

export function applyAccentDom(accent: AccentColor, dark: boolean): void {
  const [primary, hover, bubbleOut] = dark ? ACCENT_TOKENS[accent].dark : ACCENT_TOKENS[accent].light;
  const root = document.documentElement;
  root.style.setProperty('--color-primary', primary);
  root.style.setProperty('--color-primary-hover', hover);
  root.style.setProperty('--color-bubble-out', bubbleOut);
  root.dataset.accent = accent;
}

export function applyFontSizeDom(size: FontSizePreference): void {
  document.documentElement.dataset.fontSize = size;
}

export function applyThemeDom(pref: ThemePreference): void {
  const prefersDark =
    typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const dark = pref === 'dark' || (pref === 'system' && prefersDark);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#1E293B' : '#F7F8FA');
  applyAccentDom(readAccentPreference(), dark);
  applyFontSizeDom(readFontSizePreference());
}

export function saveThemePreference(pref: ThemePreference): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, pref);
  } catch {
    // Bỏ qua nếu trình duyệt chặn localStorage.
  }
  applyThemeDom(pref);
}

export function saveAccentPreference(accent: AccentColor): void {
  try {
    localStorage.setItem(ACCENT_STORAGE_KEY, accent);
  } catch {
    // Bỏ qua nếu trình duyệt chặn localStorage.
  }
  const dark = document.documentElement.dataset.theme === 'dark';
  applyAccentDom(accent, dark);
}

export function saveFontSizePreference(size: FontSizePreference): void {
  try {
    localStorage.setItem(FONT_SIZE_STORAGE_KEY, size);
  } catch {
    // Bỏ qua nếu trình duyệt chặn localStorage.
  }
  applyFontSizeDom(size);
}
