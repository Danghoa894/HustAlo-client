// client/src/features/chat/useTypingEmitter.ts — typing:start khi gõ, throttle TYPING_CLIENT_THROTTLE_MS (3 s);
// typing:stop khi gửi tin, xóa hết nội dung hoặc ô nhập mất focus. Server không ack typing → gửi không chờ.
import { useCallback, useEffect, useRef } from 'react';
import { EVENTS, TYPING_CLIENT_THROTTLE_MS } from '../../lib/api/contract';
import { emitFireAndForget } from '../../lib/socket/emit';
import { socket } from '../../lib/socket/socket';

export function useTypingEmitter(conversationId: string, now: () => number = () => Date.now()) {
  const lastStart = useRef<number | null>(null);

  const stop = useCallback(() => {
    if (lastStart.current === null) return;
    lastStart.current = null;
    emitFireAndForget(EVENTS.TYPING_STOP, { conversationId });
  }, [conversationId]);

  const onInput = useCallback(
    (text: string) => {
      if (text.trim() === '') {
        stop();
        return;
      }
      const t = now();
      if (lastStart.current !== null && t - lastStart.current < TYPING_CLIENT_THROTTLE_MS) return;
      if (!socket.connected) return;
      lastStart.current = t;
      emitFireAndForget(EVENTS.TYPING_START, { conversationId });
    },
    [conversationId, now, stop],
  );

  // Rời phòng khi đang gõ → typing:stop.
  useEffect(() => stop, [stop]);

  return { onInput, stop };
}
