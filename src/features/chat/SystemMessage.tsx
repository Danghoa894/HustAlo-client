// client/src/features/chat/SystemMessage.tsx — dòng tin SYSTEM (server lưu nội dung dạng text) giữa danh sách tin.
import type { Message } from '../../lib/api/contract';

export function SystemMessage({ message }: { message: Message }) {
  if (!message.content) return null;
  return (
    <p dir="auto" className="my-3 px-4 text-center text-xs text-text-secondary" role="note">
      {message.content}
    </p>
  );
}
