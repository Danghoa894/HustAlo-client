// src/lib/socket/ready.ts — server đã sẵn sàng nhận event hay chưa. Sau khi handshake xong (client nhận `connect`),
// hustalo-server còn chờ MongoDB để vào các room rồi mới đăng ký handler (sockets/index.ts); event gửi trong khoảng đó
// mất im lặng, không có ACK. Server phát `presence:list` ngay trước khi đăng ký handler nên đó là tín hiệu sẵn sàng.
import { EVENTS } from '../api/contract';
import type { AppSocket } from './socket';

/** Không thấy presence:list sau khoảng này kể từ `connect` → cứ gửi (không chặn vĩnh viễn). */
export const READY_FALLBACK_MS = 3000;

interface Waiting {
  run: () => void;
  /** Mất kết nối trước khi sẵn sàng. */
  drop: () => void;
}

export interface ReadyGate {
  /** Chạy `run` ngay nếu server đã sẵn sàng, ngược lại xếp hàng theo thứ tự. Trả về hàm bỏ khỏi hàng đợi. */
  whenReady: (run: () => void, drop?: () => void) => () => void;
}

export function createReadyGate(source: Pick<AppSocket, 'on'>): ReadyGate {
  let ready = false;
  let queue: Waiting[] = [];
  let fallback: ReturnType<typeof setTimeout> | null = null;

  const stopFallback = () => {
    if (fallback) clearTimeout(fallback);
    fallback = null;
  };
  const open = () => {
    stopFallback();
    ready = true;
    const pending = queue;
    queue = [];
    for (const w of pending) w.run();
  };

  source.on('connect', () => {
    ready = false;
    stopFallback();
    fallback = setTimeout(open, READY_FALLBACK_MS);
  });
  source.on(EVENTS.PRESENCE_LIST, open);
  source.on('disconnect', () => {
    ready = false;
    stopFallback();
    const pending = queue;
    queue = [];
    for (const w of pending) w.drop();
  });

  return {
    whenReady: (run, drop = () => undefined) => {
      if (ready) {
        run();
        return () => undefined;
      }
      const entry: Waiting = { run, drop };
      queue.push(entry);
      return () => {
        queue = queue.filter((w) => w !== entry);
      };
    },
  };
}
