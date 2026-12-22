// client/src/components/ui/Avatar.tsx — ảnh đại diện (`avatarUrl` từ server: POST /users/me/avatar trả `/uploads/…`
// cùng origin, hoặc URL S3 nếu server cấu hình) với chữ cái đầu + màu gradient theo tên khi chưa có ảnh / ảnh lỗi.
// Tên là dữ liệu người dùng → chỉ render dạng text.
import { useState } from 'react';

export interface AvatarProps {
  name: string;
  /** Ảnh đại diện; null/undefined → chữ cái đầu. */
  src?: string | null;
  size?: number;
  className?: string;
}

const AVATAR_GRADIENTS = [
  'from-blue-500 to-indigo-600',
  'from-violet-500 to-purple-600',
  'from-emerald-500 to-teal-600',
  'from-amber-500 to-orange-600',
  'from-rose-500 to-pink-600',
  'from-cyan-500 to-sky-600',
  'from-fuchsia-500 to-purple-600',
  'from-teal-500 to-emerald-600',
] as const;

/** Chọn màu nền gradient ổn định theo tên người dùng/nhóm. */
export function avatarGradient(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return AVATAR_GRADIENTS[hash % AVATAR_GRADIENTS.length] ?? AVATAR_GRADIENTS[0];
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1] ?? '') : '';
  return (Array.from(first)[0] ?? '?').toUpperCase() + (Array.from(last)[0] ?? '').toUpperCase();
}

/** Chỉ nhận đường dẫn cùng origin hoặc http(s) (không javascript:/data: từ dữ liệu người dùng). */
export function safeImageUrl(src: string | null | undefined): string | null {
  if (!src) return null;
  if (src.startsWith('/') && !src.startsWith('//')) return src;
  return /^https?:\/\//i.test(src) ? src : null;
}

export function Avatar({ name, src, size = 40, className = '' }: AvatarProps) {
  const url = safeImageUrl(src);
  const [failed, setFailed] = useState<string | null>(null);
  const showImage = url !== null && failed !== url;
  const fallbackTone = showImage ? 'bg-surface-3 text-text' : `bg-gradient-to-br ${avatarGradient(name)} text-white`;
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-pill font-semibold shadow-sm ${fallbackTone} ${className}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}
    >
      {showImage ? (
        <img
          src={url}
          alt=""
          width={size}
          height={size}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
          onError={() => {
            setFailed(url);
          }}
        />
      ) : (
        initials(name)
      )}
    </span>
  );
}
