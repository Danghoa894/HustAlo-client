// client/src/components/ui/Popover.tsx — lớp nổi neo theo một phần tử (Menu, ReactionPickerButton). Render qua portal với
// `position: fixed` để không bị vùng cuộn/thanh bên cắt mất; tự lật trên/dưới và luôn nằm trọn trong màn hình.
// Neo nằm trong hộp thoại thì portal vào chính hộp thoại đó (giữ focus trap và aria-modal của Modal).
import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { placePopover, type PopoverAlign, type PopoverSide } from './popover-position';

export interface PopoverProps {
  anchorRef: RefObject<HTMLElement>;
  /** Phần tử bọc nội dung — nơi gọi dùng để nhận biết click ra ngoài. */
  popoverRef: RefObject<HTMLDivElement>;
  /** Cạnh được căn theo neo: `start` = mép trái, `end` = mép phải. */
  align: PopoverAlign;
  side?: PopoverSide;
  children: ReactNode;
}

export function Popover({ anchorRef, popoverRef, align, side = 'bottom', children }: PopoverProps) {
  const container = useRef(anchorRef.current?.closest('[role="dialog"]') ?? document.body);

  useLayoutEffect(() => {
    const update = () => {
      const anchor = anchorRef.current;
      const el = popoverRef.current;
      if (!anchor || !el) return;
      const { left, top } = placePopover(
        anchor.getBoundingClientRect(),
        { width: el.offsetWidth, height: el.offsetHeight },
        { width: window.innerWidth, height: window.innerHeight },
        align,
        side,
      );
      el.style.left = `${left}px`;
      el.style.top = `${top}px`;
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true); // capture: cả khi danh sách tin nhắn cuộn
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [anchorRef, popoverRef, align, side]);

  return createPortal(
    <div ref={popoverRef} className="fixed left-0 top-0 z-modal w-max max-w-[calc(100vw-16px)]">
      {children}
    </div>,
    container.current,
  );
}
