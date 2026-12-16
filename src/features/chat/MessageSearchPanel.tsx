// client/src/features/chat/MessageSearchPanel.tsx — tìm tin trong hội thoại: GET /conversations/:id/messages/search?q=
// (chỉ mục văn bản của server, tối đa 50 kết quả, không gồm tin đã thu hồi). Chọn kết quả → cuộn tới tin nếu đã tải;
// chưa tải → nhắc cuộn lên để tải tin cũ hơn.
import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useId, useState } from 'react';
import { IconButton } from '../../components/ui/IconButton';
import { Spinner } from '../../components/ui/Spinner';
import { vi } from '../../i18n/vi';
import { useDebounced } from '../../lib/hooks/useDebounced';
import { formatClock, formatListTime } from '../../lib/time/format';
import { useUiStore } from '../../stores/ui.store';
import { messageSnippet } from './MessageContent';
import { messagesApi } from './messages.api';

export const MESSAGE_SEARCH_MIN = 2;

export function MessageSearchPanel({ conversationId, onClose }: { conversationId: string; onClose: () => void }) {
  const [raw, setRaw] = useState('');
  const inputId = useId();
  const q = useDebounced(raw.trim(), 300);
  const enabled = q.length >= MESSAGE_SEARCH_MIN;
  const pushToast = useUiStore((s) => s.pushToast);
  const results = useQuery({
    queryKey: ['messages-search', conversationId, q],
    queryFn: () => messagesApi.search(conversationId, q),
    enabled,
    staleTime: 30_000,
  });

  const jump = (id: string) => {
    const el = document.querySelector<HTMLElement>(`[data-message-id="${id}"]`);
    if (!el) {
      pushToast('warning', vi.chat.searchNotLoaded);
      return;
    }
    el.scrollIntoView({ block: 'center' });
    el.focus();
  };

  return (
    <div className="border-b border-border bg-surface-2 px-4 py-2">
      <div className="flex items-center gap-2">
        <label htmlFor={inputId} className="sr-only">
          {vi.chat.searchMessages}
        </label>
        <input
          id={inputId}
          type="search"
          autoFocus
          value={raw}
          placeholder={vi.chat.searchMessages}
          onChange={(e) => {
            setRaw(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose();
          }}
          className="min-h-[40px] flex-1 rounded-pill border border-border-strong bg-surface px-3 text-base text-text placeholder:text-text-secondary"
        />
        <IconButton label={vi.common.close} icon={<X size={18} aria-hidden="true" />} onClick={onClose} />
      </div>
      {enabled ? (
        <div className="mt-2 max-h-60 overflow-y-auto">
          {results.isFetching ? (
            <Spinner size={16} label={vi.app.loading} />
          ) : results.isError ? (
            <p className="text-sm text-danger">{vi.chat.searchError}</p>
          ) : (results.data ?? []).length === 0 ? (
            <p className="text-sm text-text-secondary">{vi.conversations.noResults(q)}</p>
          ) : (
            <ul role="list" aria-label={vi.chat.searchResults}>
              {(results.data ?? []).map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    onClick={() => {
                      jump(m.id);
                    }}
                    className="flex w-full flex-col rounded-md px-2 py-1 text-left hover:bg-surface-3"
                  >
                    <span className="flex justify-between gap-2 text-xs text-text-secondary">
                      <span className="truncate font-medium">{m.sender.displayName}</span>
                      <span className="shrink-0">
                        {formatListTime(m.createdAt)} {formatClock(m.createdAt)}
                      </span>
                    </span>
                    <span dir="auto" className="line-clamp-2 text-sm text-text">
                      {messageSnippet(m)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
