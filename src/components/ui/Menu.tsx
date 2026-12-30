// client/src/components/ui/Menu.tsx — menu thả xuống (RoomMenu, MemberRow): role="menu", Esc/click ngoài để đóng,
// ↑/↓ di chuyển, focus mục đầu khi mở, trả focus về nút khi đóng (ui_ux_spec.md §6.3).
// `open` + `onOpenChange` (tùy chọn) cho phép mở từ bên ngoài — MessageActions mở bằng nhấn giữ / chuột phải
// (EC-MSG-018). Đóng khi `pointerdown` ra ngoài (không dùng `mousedown`: sau khi nhả tay trên cảm ứng trình duyệt
// có thể phát mousedown giả lập vào bubble, làm đóng ngay menu vừa mở bằng nhấn giữ).
import { MoreHorizontal } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { IconButton } from './IconButton';
import { Popover } from './Popover';
import type { PopoverAlign } from './popover-position';

export interface MenuItem {
  label: string;
  onSelect: () => void;
  danger?: boolean;
}

export interface MenuProps {
  label: string;
  items: MenuItem[];
  /** Mép menu căn theo nút: `end` (mặc định, nút ở bên phải) hoặc `start` (nút ở bên trái, vd. tin nhận được). */
  align?: PopoverAlign;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function Menu({ label, items, align = 'end', open: controlledOpen, onOpenChange }: MenuProps) {
  const [innerOpen, setInnerOpen] = useState(false);
  const open = controlledOpen ?? innerOpen;
  const setOpen = (next: boolean) => {
    if (controlledOpen === undefined) setInnerOpen(next);
    onOpenChange?.(next);
  };
  const menuId = useId();
  const popoverRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  // Listener ngoài (effect) luôn gọi bản setOpen mới nhất (controlled/uncontrolled) mà không đăng ký lại.
  const closeRef = useRef(setOpen);
  closeRef.current = setOpen;

  useEffect(() => {
    if (!open) return;
    popoverRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!popoverRef.current?.contains(target) && !triggerRef.current?.contains(target)) closeRef.current(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('pointerdown', onDown);
    };
  }, [open]);

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    const list = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    const i = list.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'Tab') {
      close(); // menu nằm ở portal: trả focus về nút để Tab đi tiếp từ đó
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = e.key === 'ArrowDown' ? (i + 1) % list.length : (i - 1 + list.length) % list.length;
      list[next]?.focus();
    }
  };

  if (items.length === 0) return null;
  return (
    <div>
      <IconButton
        ref={triggerRef}
        label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        icon={<MoreHorizontal size={20} aria-hidden="true" />}
        onClick={() => {
          setOpen(!open);
        }}
      />
      {open ? (
        <Popover anchorRef={triggerRef} popoverRef={popoverRef} align={align}>
          <ul
            id={menuId}
            role="menu"
            aria-label={label}
            onKeyDown={onKeyDown}
            className="min-w-[220px] rounded-md border border-border bg-surface py-1 shadow-md"
          >
            {items.map((item) => (
              <li key={item.label} role="none">
                <button
                  type="button"
                  role="menuitem"
                  className={`flex min-h-[44px] w-full items-center px-4 text-left text-base hover:bg-surface-3 focus:bg-surface-3 ${item.danger ? 'text-danger' : 'text-text'}`}
                  onClick={() => {
                    setOpen(false);
                    item.onSelect();
                  }}
                >
                  {item.label}
                </button>
              </li>
            ))}
          </ul>
        </Popover>
      ) : null}
    </div>
  );
}
