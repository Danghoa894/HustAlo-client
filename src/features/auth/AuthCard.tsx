// client/src/features/auth/AuthCard.tsx — khung Đăng nhập / Đăng ký hiện đại 2 cột trên desktop, gọn 1 cột trên mobile.
import { MessageSquare, ShieldCheck, Video } from 'lucide-react';
import type { ReactNode } from 'react';
import { vi } from '../../i18n/vi';

const HIGHLIGHTS = [
  { icon: MessageSquare, text: 'Nhắn tin 1-1 & nhóm tức thời với Emoji, Reactions' },
  { icon: Video, text: 'Gọi thoại, gọi video WebRTC & chia sẻ màn hình' },
  { icon: ShieldCheck, text: 'Đồng bộ đa thiết bị, giao diện Sáng / Tối linh hoạt' },
] as const;

export function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="auth-backdrop flex min-h-full items-start justify-center px-4 py-8 md:items-center">
      <div className="grid w-full max-w-[440px] overflow-hidden rounded-2xl border border-border/80 bg-surface shadow-xl md:max-w-[860px] md:grid-cols-2">
        <aside
          aria-hidden="true"
          className="hidden flex-col justify-between bg-gradient-to-br from-primary via-primary to-blue-700 p-10 text-white md:flex"
        >
          <div>
            <p className="flex items-center gap-2.5 text-xl font-bold tracking-tight">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/20 text-base font-extrabold backdrop-blur-sm">
                H
              </span>
              {vi.app.name}
            </p>
            <h2 className="mt-8 text-3xl font-bold leading-snug">Kết nối nhanh chóng, trò chuyện mượt mà.</h2>
            <p className="mt-3 text-sm leading-relaxed text-white/85">
              Nền tảng nhắn tin và gọi video thời gian thực dành cho sinh viên &amp; đội nhóm.
            </p>
          </div>
          <ul className="mt-8 flex flex-col gap-3.5 text-sm text-white/95">
            {HIGHLIGHTS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/15">
                  <Icon size={16} />
                </span>
                <span>{text}</span>
              </li>
            ))}
          </ul>
        </aside>

        <div className="p-6 md:p-9">
          <p className="mb-6 flex items-center gap-2 text-lg font-bold text-primary md:hidden">
            <span
              aria-hidden="true"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-sm text-primary-on"
            >
              H
            </span>
            {vi.app.name}
          </p>
          <h1 className="mb-6 text-2xl font-semibold text-text">{title}</h1>
          {children}
        </div>
      </div>
    </main>
  );
}
