// client/src/features/chat/MessageContent.tsx — phần thân bubble theo loại tin:
// - TEXT: nội dung dir="auto", React escape (không dangerouslySetInnerHTML).
// - IMAGE: ảnh từ file.url (đường dẫn /uploads cùng origin hoặc http(s)), bấm mở xem phóng to (ImageLightbox) hoặc
//   Ctrl/Cmd+Click mở tab mới; chú thích (nếu có).
// - FILE: tên + dung lượng, liên kết tải xuống.
// - Đã thu hồi: placeholder nghiêng.
import { Ban, FileText } from 'lucide-react';
import { useState } from 'react';
import { safeImageUrl } from '../../components/ui/Avatar';
import { vi } from '../../i18n/vi';
import type { Message } from '../../lib/api/contract';
import { formatBytes } from '../../lib/time/format';
import { ImageLightbox } from './ImageLightbox';

export function MessageContent({ m, mine }: { m: Message; mine: boolean }) {
  const [lightboxOpen, setLightboxOpen] = useState(false);
  // Trên bubble của mình (nền primary) chữ phụ phải giữ màu chữ bubble để đủ tương phản AA.
  const muted = mine ? '' : 'text-text-secondary';
  if (m.recalledAt !== null) {
    return (
      <span className={`inline-flex items-center gap-1 italic ${muted}`}>
        <Ban size={14} aria-hidden="true" />
        {vi.chat.revoked}
      </span>
    );
  }
  const url = safeImageUrl(m.file?.url);
  const caption = m.content ? (
    <span dir="auto" className="bubble-text whitespace-pre-wrap break-words">
      {m.content}
    </span>
  ) : null;
  if (m.type === 'IMAGE' && m.file && url) {
    return (
      <span className="flex flex-col gap-1">
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={vi.chat.openImage(m.file.name)}
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            setLightboxOpen(true);
          }}
        >
          <img
            src={url}
            alt={m.file.name}
            loading="lazy"
            className="max-h-72 max-w-full cursor-zoom-in rounded-md object-contain"
          />
        </a>
        {lightboxOpen ? (
          <ImageLightbox
            src={url}
            name={m.file.name}
            onClose={() => {
              setLightboxOpen(false);
            }}
          />
        ) : null}
        {caption}
      </span>
    );
  }
  if (m.type === 'FILE' && m.file && url) {
    return (
      <span className="flex flex-col gap-1">
        <a
          href={url}
          download={m.file.name}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={vi.chat.downloadFile(m.file.name)}
          className="flex items-center gap-2 underline-offset-2 hover:underline"
        >
          <FileText size={20} aria-hidden="true" className="shrink-0" />
          <span className="flex min-w-0 flex-col">
            <span dir="auto" className="truncate font-medium">
              {m.file.name}
            </span>
            <span className={`text-xs ${muted}`}>{formatBytes(m.file.size)}</span>
          </span>
        </a>
        {caption}
      </span>
    );
  }
  if (m.content === null) return <span className={`italic ${muted}`}>{vi.chat.unreadable}</span>;
  return caption;
}

/** Một dòng tóm tắt tin (trích dẫn trả lời, kết quả tìm kiếm). */
export function messageSnippet(m: Pick<Message, 'type' | 'content' | 'file' | 'recalledAt'>): string {
  if (m.recalledAt) return vi.chat.revoked;
  if (m.type === 'IMAGE') return m.content || vi.chat.imageLabel;
  if (m.type === 'FILE') return m.file?.name ?? vi.chat.fileLabel;
  return m.content ?? '';
}
