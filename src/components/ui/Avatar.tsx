// client/src/components/ui/Avatar.tsx — ảnh đại diện (`avatarUrl` từ server: POST /users/me/avatar trả `/uploads/…`
// cùng origin, hoặc URL S3 nếu server cấu hình) với chữ cái đầu của tên làm nền dự phòng (chưa có ảnh / ảnh lỗi).
// Tên là dữ liệu người dùng → chỉ render dạng text.
import { useState } from 'react';

export interface AvatarProps {
  name: string;
  /** Ảnh đại diện; null/undefined → chữ cái đầu. */
  src?: string | null;
  size?: number;
  className?: string;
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
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-pill bg-surface-3 font-semibold text-text ${className}`}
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
