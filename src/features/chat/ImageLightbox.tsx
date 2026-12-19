// client/src/features/chat/ImageLightbox.tsx — xem ảnh toàn màn hình với phóng to/thu nhỏ, mở tab mới, tải xuống,
// đóng bằng nút X, phím Esc hoặc bấm ra nền tối.
import { Download, ExternalLink, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { vi } from '../../i18n/vi';

export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 3;
export const ZOOM_STEP = 0.25;

export interface ImageLightboxProps {
  src: string;
  name: string;
  onClose: () => void;
}

export function ImageLightbox({ src, name, onClose }: ImageLightboxProps) {
  const [zoom, setZoom] = useState(1);

  const zoomIn = () => {
    setZoom((z) => Math.min(MAX_ZOOM, Number((z + ZOOM_STEP).toFixed(2))));
  };
  const zoomOut = () => {
    setZoom((z) => Math.max(MIN_ZOOM, Number((z - ZOOM_STEP).toFixed(2))));
  };
  const resetZoom = () => {
    setZoom(1);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setZoom((z) => Math.min(MAX_ZOOM, Number((z + ZOOM_STEP).toFixed(2))));
      } else if (e.key === '-') {
        e.preventDefault();
        setZoom((z) => Math.max(MIN_ZOOM, Number((z - ZOOM_STEP).toFixed(2))));
      } else if (e.key === '0') {
        e.preventDefault();
        setZoom(1);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  const percent = `${String(Math.round(zoom * 100))}%`;
  const btnCls =
    'inline-flex h-9 w-9 items-center justify-center rounded-md text-white/90 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-40';

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={name}
      className="fixed inset-0 z-50 flex flex-col bg-black/85 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex items-center justify-between gap-3 bg-black/50 px-4 py-2.5 text-white"
        onClick={(e) => {
          e.stopPropagation();
        }}
      >
        <span dir="auto" className="min-w-0 truncate text-sm font-medium">
          {name}
        </span>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            aria-label={vi.chat.lightbox.zoomOut}
            title={vi.chat.lightbox.zoomOut}
            disabled={zoom <= MIN_ZOOM}
            onClick={zoomOut}
            className={btnCls}
          >
            <ZoomOut size={18} aria-hidden="true" />
          </button>
          <span className="min-w-[3.25rem] text-center text-xs tabular-nums text-white/90">{percent}</span>
          <button
            type="button"
            aria-label={vi.chat.lightbox.zoomIn}
            title={vi.chat.lightbox.zoomIn}
            disabled={zoom >= MAX_ZOOM}
            onClick={zoomIn}
            className={btnCls}
          >
            <ZoomIn size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={vi.chat.lightbox.resetZoom}
            title={vi.chat.lightbox.resetZoom}
            disabled={zoom === 1}
            onClick={resetZoom}
            className={btnCls}
          >
            <RotateCcw size={16} aria-hidden="true" />
          </button>
          <a
            href={src}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={vi.chat.lightbox.openInNewTab}
            title={vi.chat.lightbox.openInNewTab}
            className={btnCls}
          >
            <ExternalLink size={18} aria-hidden="true" />
          </a>
          <a
            href={src}
            download={name}
            aria-label={vi.chat.lightbox.download}
            title={vi.chat.lightbox.download}
            className={btnCls}
          >
            <Download size={18} aria-hidden="true" />
          </a>
          <button
            type="button"
            aria-label={vi.chat.lightbox.close}
            title={vi.chat.lightbox.close}
            onClick={onClose}
            className={btnCls}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-4">
        <img
          src={src}
          alt={name}
          style={{ transform: `scale(${String(zoom)})` }}
          className="max-h-[85vh] max-w-[92vw] rounded-md object-contain shadow-2xl transition-transform duration-150"
          onClick={(e) => {
            e.stopPropagation();
          }}
          onDoubleClick={(e) => {
            e.stopPropagation();
            setZoom((z) => (z === 1 ? 2 : 1));
          }}
        />
      </div>
    </div>,
    document.body,
  );
}
