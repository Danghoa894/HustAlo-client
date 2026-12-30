// client/src/features/chat/ReactionBar.tsx — nút thả cảm xúc nhanh và thanh hiển thị các biểu cảm trên mỗi tin nhắn.
import { SmilePlus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Popover } from '../../components/ui/Popover';
import { vi } from '../../i18n/vi';
import type { MessageReaction } from '../../lib/api/contract';

export const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🔥'] as const;

export interface ReactionGroup {
  emoji: string;
  count: number;
  mine: boolean;
}

/** Gom nhóm cảm xúc theo emoji, giữ thứ tự xuất hiện đầu tiên và đánh dấu cảm xúc của chính mình. */
export function groupReactions(reactions: readonly MessageReaction[], meId: string): ReactionGroup[] {
  const map = new Map<string, ReactionGroup>();
  for (const r of reactions) {
    const existing = map.get(r.emoji);
    if (existing) {
      existing.count += 1;
      if (r.userId === meId) existing.mine = true;
    } else {
      map.set(r.emoji, { emoji: r.emoji, count: 1, mine: r.userId === meId });
    }
  }
  return Array.from(map.values());
}

export function ReactionPickerButton({ mine, onReact }: { mine: boolean; onReact: (emoji: string) => void }) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    popoverRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!popoverRef.current?.contains(target) && !triggerRef.current?.contains(target)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <span
      className={`${open ? 'opacity-100' : 'opacity-0'} transition-opacity focus-within:opacity-100 group-hover:opacity-100`}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-label={vi.chat.react}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => {
          setOpen((prev) => !prev);
        }}
        className="inline-flex h-7 w-7 items-center justify-center rounded-pill text-text-secondary transition-colors hover:bg-surface-3 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <SmilePlus size={16} aria-hidden="true" />
      </button>
      {open ? (
        <Popover anchorRef={triggerRef} popoverRef={popoverRef} align={mine ? 'end' : 'start'} side="top">
          <div
            role="menu"
            aria-label={vi.chat.react}
            className="flex items-center gap-0.5 rounded-pill border border-border bg-surface-2 px-1.5 py-1 shadow-lg"
          >
            {QUICK_REACTIONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                role="menuitem"
                aria-label={emoji}
                onClick={() => {
                  setOpen(false);
                  onReact(emoji);
                }}
                className="flex h-7 w-7 items-center justify-center rounded-pill text-base transition-transform hover:scale-125 hover:bg-surface-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {emoji}
              </button>
            ))}
          </div>
        </Popover>
      ) : null}
    </span>
  );
}

export function ReactionBar({
  reactions,
  meId,
  mine,
  onToggle,
}: {
  reactions: readonly MessageReaction[];
  meId: string;
  mine: boolean;
  onToggle?: (emoji: string) => void;
}) {
  const groups = groupReactions(reactions, meId);
  if (groups.length === 0) return null;

  return (
    <div className={`mt-1 flex flex-wrap gap-1 ${mine ? 'justify-end' : 'justify-start'}`}>
      {groups.map((g) => (
        <button
          key={g.emoji}
          type="button"
          aria-pressed={g.mine}
          aria-label={vi.chat.reactionLabel(g.emoji, g.count)}
          onClick={() => {
            onToggle?.(g.emoji);
          }}
          className={`inline-flex items-center gap-1 rounded-pill border px-2 py-0.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            g.mine
              ? 'border-primary bg-primary/15 text-text'
              : 'border-border bg-surface-2 text-text-secondary hover:bg-surface-3'
          }`}
        >
          <span aria-hidden="true">{g.emoji}</span>
          <span className="tabular-nums">{g.count}</span>
        </button>
      ))}
    </div>
  );
}
