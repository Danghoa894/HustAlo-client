// client/src/lib/hooks/useMediaQuery.ts — theo dõi media query, cập nhật khi xoay màn hình / đổi cỡ cửa sổ.
import { useEffect, useState } from 'react';

/** Dưới breakpoint `md` của Tailwind (bố cục một cột). */
export const MOBILE_QUERY = '(max-width: 767px)';

const matches = (query: string) => typeof window.matchMedia === 'function' && window.matchMedia(query).matches;

export function useMediaQuery(query: string): boolean {
  const [value, setValue] = useState(() => matches(query));
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(query);
    const update = () => {
      setValue(media.matches);
    };
    update();
    media.addEventListener('change', update);
    return () => {
      media.removeEventListener('change', update);
    };
  }, [query]);
  return value;
}
