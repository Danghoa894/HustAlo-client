import { EVENTS, SOCKET_ACK_TIMEOUT_MS } from '../api/contract';
import { describe, expect, it, vi } from 'vitest';
import { AckTimeoutError, emitWithAck, type AckEmitter } from './emit';

function fakeEmitter(reply: (payload: unknown) => [Error | null, unknown]) {
  const timeout = vi.fn((_ms: number) => ({
    emit: (_ev: string, env: unknown, cb: (err: Error | null, res: unknown) => void) => {
      const [err, res] = reply(env);
      cb(err, res);
    },
  }));
  return { emitter: { timeout } satisfies AckEmitter, timeout };
}

describe('lib/socket/emit emitWithAck', () => {
  it('gửi payload nguyên văn (server không dùng envelope), timeout SOCKET_ACK_TIMEOUT_MS', async () => {
    let sent: unknown;
    const { emitter, timeout } = fakeEmitter((payload) => {
      sent = payload;
      return [null, { ok: true, data: { joined: true } }];
    });
    const res = await emitWithAck(EVENTS.CONVERSATION_JOIN, { conversationId: 'c1' }, emitter);
    expect(timeout).toHaveBeenCalledWith(SOCKET_ACK_TIMEOUT_MS);
    expect(sent).toEqual({ conversationId: 'c1' });
    expect(res).toEqual({ ok: true, data: { joined: true } });
  });

  it('ACK lỗi được trả nguyên dạng {ok:false, error}', async () => {
    const { emitter } = fakeEmitter(() => [null, { ok: false, error: { code: 'RATE_LIMITED', message: 'x' } }]);
    await expect(
      emitWithAck(EVENTS.CONVERSATION_JOIN, { conversationId: 'c1' }, emitter),
    ).resolves.toMatchObject({
      ok: false,
      error: { code: 'RATE_LIMITED' },
    });
  });

  it('không có ACK trong thời hạn → AckTimeoutError', async () => {
    const { emitter } = fakeEmitter(() => [new Error('operation has timed out'), undefined]);
    await expect(
      emitWithAck(EVENTS.CONVERSATION_JOIN, { conversationId: 'c1' }, emitter),
    ).rejects.toBeInstanceOf(AckTimeoutError);
  });
});
