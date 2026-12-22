// client/src/features/chat/EmptyRoomPlaceholder.tsx — màn hình chào khi chưa chọn hội thoại trên /chats.
import { MessageCircle, Smile, Video } from 'lucide-react';
import { vi } from '../../i18n/vi';

const TIPS = [
  {
    icon: MessageCircle,
    title: 'Nhắn tin 1-1 & Nhóm',
    desc: 'Gửi chữ, ảnh, tệp, trả lời và đồng bộ trạng thái tức thời.',
  },
  {
    icon: Video,
    title: 'Gọi Video & Chia sẻ màn hình',
    desc: 'Kết nối WebRTC trực tiếp sắc nét, chuyển loa và chia sẻ màn hình.',
  },
  {
    icon: Smile,
    title: 'Emoji & Thả cảm xúc',
    desc: 'Bày tỏ cảm xúc nhanh, xem ảnh phóng to và quản lý kho tệp tiện lợi.',
  },
] as const;

export function EmptyRoomPlaceholder() {
  return (
    <div className="chat-wallpaper flex h-full items-center justify-center p-6">
      <div className="w-full max-w-lg rounded-2xl border border-border/80 bg-surface/90 p-8 text-center shadow-lg backdrop-blur-md">
        <div
          aria-hidden="true"
          className="mx-auto mb-4 inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-indigo-600 text-2xl font-extrabold text-white shadow-md"
        >
          H
        </div>
        <h2 className="text-xl font-bold text-text">Chào mừng đến với {vi.app.name}</h2>
        <p className="mt-2 text-sm text-text-secondary">{vi.chat.emptyRoom}</p>

        <div className="mt-6 grid gap-3 text-left sm:grid-cols-3">
          {TIPS.map(({ icon: Icon, title, desc }) => (
            <div key={title} className="rounded-xl border border-border/70 bg-surface-2/80 p-3.5">
              <span
                aria-hidden="true"
                className="mb-2 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-primary/15 text-primary"
              >
                <Icon size={16} />
              </span>
              <p className="text-xs font-semibold text-text">{title}</p>
              <p className="mt-1 text-[11px] leading-relaxed text-text-secondary">{desc}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
