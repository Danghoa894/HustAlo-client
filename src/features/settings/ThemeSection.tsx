// client/src/features/settings/ThemeSection.tsx — cài đặt giao diện Theo hệ thống / Sáng / Tối (ui_ux_spec.md §1.5, §2, §3.8).
import { Monitor, Moon, Sun } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { readThemePreference, saveThemePreference, type ThemePreference } from '../../lib/theme/theme';
import { vi } from '../../i18n/vi';

const OPTIONS: { value: ThemePreference; icon: ReactNode }[] = [
  { value: 'system', icon: <Monitor size={20} aria-hidden="true" /> },
  { value: 'light', icon: <Sun size={20} aria-hidden="true" /> },
  { value: 'dark', icon: <Moon size={20} aria-hidden="true" /> },
];

export function ThemeSection() {
  const [selected, setSelected] = useState<ThemePreference>(() => readThemePreference());

  const onSelect = (pref: ThemePreference) => {
    setSelected(pref);
    saveThemePreference(pref);
  };

  return (
    <section aria-labelledby="settings-theme-heading" className="max-w-lg">
      <h2 id="settings-theme-heading" className="mb-1 text-xl font-semibold">
        {vi.settings.theme.title}
      </h2>
      <p className="mb-4 text-sm text-text-secondary">{vi.settings.theme.hint}</p>
      <div role="radiogroup" aria-labelledby="settings-theme-heading" className="flex flex-col gap-2">
        {OPTIONS.map(({ value, icon }) => {
          const checked = selected === value;
          return (
            <label
              key={value}
              className={`flex min-h-[44px] cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-base transition-colors ${
                checked ? 'border-primary bg-surface-3 font-medium' : 'border-border hover:bg-surface-2'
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
    </section>
  );
}
