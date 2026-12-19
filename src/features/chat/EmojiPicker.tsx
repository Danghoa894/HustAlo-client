// client/src/features/chat/EmojiPicker.tsx — bảng chọn biểu tượng cảm xúc phân nhóm, đóng khi nhấn Esc hoặc bấm ra ngoài.
import { Smile } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { IconButton } from '../../components/ui/IconButton';
import { vi } from '../../i18n/vi';

export type EmojiCategoryId = 'smileys' | 'gestures' | 'hearts' | 'objects';

export interface EmojiCategory {
  readonly id: EmojiCategoryId;
  readonly icon: string;
  readonly label: string;
  readonly emojis: readonly string[];
}

export const EMOJI_CATEGORIES: readonly EmojiCategory[] = [
  {
    id: 'smileys',
    icon: '😀',
    label: vi.chat.emojiCategories.smileys,
    emojis: [
      '😀',
      '😃',
      '😄',
      '😁',
      '😅',
      '😂',
      '🤣',
      '😊',
      '😇',
      '🙂',
      '😉',
      '😍',
      '🥰',
      '😘',
      '😋',
      '😜',
      '🤔',
      '😮',
      '😢',
      '😭',
      '😤',
      '😡',
      '🤯',
      '😴',
    ],
  },
  {
    id: 'gestures',
    icon: '👍',
    label: vi.chat.emojiCategories.gestures,
    emojis: ['👍', '👎', '👏', '🙌', '🤝', '🙏', '👌', '✌️', '🤞', '🤟', '👋', '💪', '👀', '🫶', '🫡', '🤦'],
  },
  {
    id: 'hearts',
    icon: '❤️',
    label: vi.chat.emojiCategories.hearts,
    emojis: ['❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '💔', '❤️‍🔥', '💖', '💘', '✨', '⭐', '🌟', '💫'],
  },
  {
    id: 'objects',
    icon: '🎉',
    label: vi.chat.emojiCategories.objects,
    emojis: ['🎉', '🎊', '🔥', '💯', '✅', '❌', '⚡', '💡', '☕', '🧋', '🍕', '🎂', '🎵', '🎮', '💻', '📌'],
  },
];

export interface EmojiPickerProps {
  onSelect: (emoji: string) => void;
  disabled?: boolean;
}

export function EmojiPicker({ onSelect, disabled = false }: EmojiPickerProps) {
  const [open, setOpen] = useState(false);
  const [activeId, setActiveId] = useState<EmojiCategoryId>('smileys');
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const activeCategory = EMOJI_CATEGORIES.find((c) => c.id === activeId) ?? EMOJI_CATEGORIES[0];

  return (
    <div ref={rootRef} className="relative">
      <IconButton
        label={vi.chat.emojiPicker}
        icon={<Smile size={20} aria-hidden="true" />}
        disabled={disabled}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          setOpen((prev) => !prev);
        }}
      />
      {open && activeCategory ? (
        <div
          role="dialog"
          aria-label={vi.chat.emojiPicker}
          className="absolute bottom-full left-0 z-30 mb-2 w-72 rounded-lg border border-border bg-surface-2 p-2 shadow-lg"
        >
          <div
            role="tablist"
            aria-label={vi.chat.emojiPicker}
            className="mb-2 flex gap-1 border-b border-border pb-1.5"
          >
            {EMOJI_CATEGORIES.map((cat) => {
              const selected = cat.id === activeCategory.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-label={cat.label}
                  title={cat.label}
                  onClick={() => {
                    setActiveId(cat.id);
                  }}
                  className={`flex-1 rounded-md py-1 text-base transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    selected ? 'bg-surface-3' : 'hover:bg-surface-3/60'
                  }`}
                >
                  {cat.icon}
                </button>
              );
            })}
          </div>
          <div className="grid max-h-48 grid-cols-8 gap-1 overflow-y-auto">
            {activeCategory.emojis.map((emoji) => (
              <button
                key={emoji}
                type="button"
                aria-label={emoji}
                onClick={() => {
                  onSelect(emoji);
                }}
                className="flex h-8 w-8 items-center justify-center rounded-md text-lg transition-colors hover:bg-surface-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
