// client/src/features/settings/ThemeSection.tsx — cài đặt Giao diện: Sáng/Tối/Theo hệ thống, Màu chủ đạo và Cỡ chữ tin nhắn.
import { Check, Monitor, Moon, Sun } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { vi } from '../../i18n/vi';
import {
  ACCENT_COLORS,
  FONT_SIZE_OPTIONS,
  accentSwatch,
  readAccentPreference,
  readFontSizePreference,
  readThemePreference,
  saveAccentPreference,
  saveFontSizePreference,
  saveThemePreference,
  type AccentColor,
  type FontSizePreference,
  type ThemePreference,
} from '../../lib/theme/theme';

const OPTIONS: { value: ThemePreference; icon: ReactNode }[] = [
  { value: 'system', icon: <Monitor size={20} aria-hidden="true" /> },
  { value: 'light', icon: <Sun size={20} aria-hidden="true" /> },
  { value: 'dark', icon: <Moon size={20} aria-hidden="true" /> },
];

export function ThemeSection() {
  const [selected, setSelected] = useState<ThemePreference>(() => readThemePreference());
  const [accent, setAccent] = useState<AccentColor>(() => readAccentPreference());
  const [fontSize, setFontSize] = useState<FontSizePreference>(() => readFontSizePreference());

  const onSelect = (pref: ThemePreference) => {
    setSelected(pref);
    saveThemePreference(pref);
  };

  const onSelectAccent = (next: AccentColor) => {
    setAccent(next);
    saveAccentPreference(next);
  };

  const onSelectFontSize = (next: FontSizePreference) => {
    setFontSize(next);
    saveFontSizePreference(next);
  };

  return (
    <section aria-labelledby="settings-theme-heading" className="flex max-w-xl flex-col gap-6">
      <div>
        <h2 id="settings-theme-heading" className="mb-1 text-xl font-semibold">
          {vi.settings.theme.title}
        </h2>
        <p className="text-sm text-text-secondary">{vi.settings.theme.hint}</p>
      </div>

      <div
        role="radiogroup"
        aria-labelledby="settings-theme-heading"
        className="flex flex-col gap-2 rounded-xl border border-border bg-surface-2/60 p-4"
      >
        {OPTIONS.map(({ value, icon }) => {
          const checked = selected === value;
          return (
            <label
              key={value}
              className={`flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-base transition-colors ${
                checked ? 'border-primary bg-primary/10 font-medium' : 'border-border bg-surface hover:bg-surface-3/60'
              }`}
            >
              <input
                type="radio"
                name="theme"
                value={value}
                checked={checked}
                onChange={() => {
                  onSelect(value);
                }}
                className="h-4 w-4 accent-primary"
              />
              {icon}
              <span>{vi.settings.theme.options[value]}</span>
            </label>
          );
        })}
      </div>

      <div className="rounded-xl border border-border bg-surface-2/60 p-4">
        <h3 className="mb-3 text-sm font-semibold text-text">{vi.settings.theme.accentTitle}</h3>
        <div className="flex flex-wrap gap-3">
          {ACCENT_COLORS.map((color) => {
            const active = accent === color;
            return (
              <button
                key={color}
                type="button"
                aria-label={vi.settings.theme.accents[color]}
                aria-pressed={active}
                title={vi.settings.theme.accents[color]}
                onClick={() => {
                  onSelectAccent(color);
                }}
                className={`flex items-center gap-2 rounded-pill border px-3 py-1.5 text-sm transition-colors ${
                  active
                    ? 'border-primary bg-primary/10 font-medium text-text'
                    : 'border-border bg-surface text-text-secondary hover:bg-surface-3/60'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="inline-flex h-5 w-5 items-center justify-center rounded-pill text-white"
                  style={{ backgroundColor: accentSwatch(color) }}
                >
                  {active ? <Check size={12} /> : null}
                </span>
                <span>{vi.settings.theme.accents[color]}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-xl border border-border bg-surface-2/60 p-4">
        <h3 className="mb-3 text-sm font-semibold text-text">{vi.settings.theme.fontSizeTitle}</h3>
        <div className="grid grid-cols-3 gap-2">
          {FONT_SIZE_OPTIONS.map((size) => {
            const active = fontSize === size;
            return (
              <button
                key={size}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  onSelectFontSize(size);
                }}
                className={`min-h-[42px] rounded-lg border px-3 py-2 text-sm transition-colors ${
                  active
                    ? 'border-primary bg-primary/10 font-semibold text-primary'
                    : 'border-border bg-surface text-text-secondary hover:bg-surface-3/60'
                }`}
              >
                {vi.settings.theme.fontSizes[size]}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
