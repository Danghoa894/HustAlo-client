// client/src/components/ui/popover-position.ts — tính vị trí lớp nổi (Popover) theo neo và kích thước màn hình.
export type PopoverAlign = 'start' | 'end';
export type PopoverSide = 'top' | 'bottom';

/** Khoảng cách tới neo. */
const GAP_PX = 4;
/** Khoảng cách tối thiểu tới mép màn hình. */
export const VIEWPORT_MARGIN_PX = 8;

interface Size {
  width: number;
  height: number;
}

const clamp = (value: number, size: number, viewport: number) =>
  Math.max(VIEWPORT_MARGIN_PX, Math.min(value, viewport - size - VIEWPORT_MARGIN_PX));

/** Ưu tiên `side`; không đủ chỗ thì lật sang phía kia; cuối cùng ép vào trong màn hình. */
export function placePopover(
  anchor: Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>,
  popover: Size,
  viewport: Size,
  align: PopoverAlign,
  side: PopoverSide,
): { left: number; top: number } {
  const above = anchor.top - GAP_PX - popover.height;
  const below = anchor.bottom + GAP_PX;
  const fitsAbove = above >= VIEWPORT_MARGIN_PX;
  const fitsBelow = below + popover.height <= viewport.height - VIEWPORT_MARGIN_PX;
  const useAbove = side === 'top' ? fitsAbove || !fitsBelow : !fitsBelow && fitsAbove;
  return {
    left: clamp(align === 'start' ? anchor.left : anchor.right - popover.width, popover.width, viewport.width),
    top: clamp(useAbove ? above : below, popover.height, viewport.height),
  };
}
