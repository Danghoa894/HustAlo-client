// Bảng hành động tin nhắn luôn nằm trọn trong màn hình (không bị thanh bên / mép màn hình che).
import { describe, expect, it } from 'vitest';
import { placePopover, VIEWPORT_MARGIN_PX } from './popover-position';

const anchor = (left: number, top: number, size = 44) => ({ left, top, right: left + size, bottom: top + size });
const menu = { width: 220, height: 180 };
const desktop = { width: 1280, height: 720 };
const mobile = { width: 375, height: 667 };

describe('placePopover', () => {
  it('đủ chỗ → mở xuống dưới, căn theo mép được chọn', () => {
    expect(placePopover(anchor(450, 200), menu, desktop, 'start', 'bottom')).toEqual({ left: 450, top: 248 });
    expect(placePopover(anchor(1000, 200), menu, desktop, 'end', 'bottom')).toEqual({ left: 824, top: 248 });
  });

  it('sát mép dưới → lật lên trên; sát mép trên → lật xuống dưới', () => {
    expect(placePopover(anchor(450, 600), menu, desktop, 'start', 'bottom').top).toBe(416);
    expect(placePopover(anchor(450, 20), menu, desktop, 'start', 'top').top).toBe(68);
  });

  it('mobile: không tràn mép trái hoặc phải', () => {
    expect(placePopover(anchor(120, 200), menu, mobile, 'end', 'bottom').left).toBe(VIEWPORT_MARGIN_PX);
    expect(placePopover(anchor(290, 200), menu, mobile, 'start', 'bottom').left).toBe(375 - 220 - VIEWPORT_MARGIN_PX);
  });

  it('neo ngoài màn hình (tin rất dài) → vẫn hiện trọn vẹn', () => {
    expect(placePopover(anchor(100, 900), menu, mobile, 'start', 'bottom').top).toBe(667 - 180 - VIEWPORT_MARGIN_PX);
    expect(placePopover(anchor(100, -400), menu, mobile, 'start', 'bottom').top).toBe(VIEWPORT_MARGIN_PX);
  });
});
