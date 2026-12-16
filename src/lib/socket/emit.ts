// client/src/lib/socket/emit.ts — gửi event Socket.IO tới hustalo-server (payload gửi thẳng, không envelope).
// - emitWithAck: chỉ dùng cho event server gọi ack (presence:list, conversation:join/leave, message:send,
//   message:seen, call:invite/accept/reject/busy/end). Chờ tối đa SOCKET_ACK_TIMEOUT_MS; quá hạn → AckTimeoutError.
// - Cả hai chờ server sẵn sàng (ready.ts) trước khi gửi; thời gian chờ ACK tính cả lúc chờ này.
// - emitFireAndForget: event server không ack (typing:*, message:delivered, call:offer/answer/ice).
import { SOCKET_ACK_TIMEOUT_MS, type AckResponse } from '../api/contract';
import { createReadyGate } from './ready';
import { socket } from './socket';

const gate = createReadyGate(socket);

export class AckTimeoutError extends Error {
  override name = 'AckTimeoutError';
}

/** Phần tối thiểu của socket.timeout(ms).emit(…) (để test bằng emitter giả). */
export interface AckEmitter {
  timeout(ms: number): {
    emit(event: string, payload: unknown, cb: (err: Error | null, res: unknown) => void): unknown;
  };
}

export function emitWithAck<D = unknown>(
  event: string,
  payload: unknown,
  target: AckEmitter = socket,
): Promise<AckResponse<D>> {
  return new Promise((resolve, reject) => {
    const timedOut = () => {
      reject(new AckTimeoutError(`${event}: không nhận được ACK`));
    };
    const send = (timeoutMs: number) => {
      target.timeout(timeoutMs).emit(event, payload, (err, res) => {
        if (err) {
          timedOut();
          return;
        }
        const r = (res ?? {}) as { ok?: boolean; data?: unknown; error?: { code?: string; message?: string } };
        resolve(
          r.ok
            ? { ok: true, data: r.data as D }
            : { ok: false, error: { code: r.error?.code ?? 'SOCKET_ERROR', message: r.error?.message ?? '' } },
        );
      });
    };
    if (target !== socket) {
      send(SOCKET_ACK_TIMEOUT_MS);
      return;
    }
    const startedAt = Date.now();
    let cancel: () => void = () => undefined;
    const waitTimer = setTimeout(() => {
      cancel();
      timedOut();
    }, SOCKET_ACK_TIMEOUT_MS);
    cancel = gate.whenReady(
      () => {
        clearTimeout(waitTimer);
        send(Math.max(1, SOCKET_ACK_TIMEOUT_MS - (Date.now() - startedAt)));
      },
      () => {
        clearTimeout(waitTimer);
        timedOut();
      },
    );
  });
}

export function emitFireAndForget(event: string, payload: unknown): void {
  if (!socket.connected) return;
  gate.whenReady(() => {
    socket.emit(event, payload);
  });
}
