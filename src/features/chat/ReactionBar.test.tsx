import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { vi as labels } from '../../i18n/vi';
import { BOB_ID, ME_ID, message } from '../../test/fixtures';
import { MessageBubble } from './MessageBubble';
import { ReactionBar, ReactionPickerButton, groupReactions } from './ReactionBar';

afterEach(() => {
  cleanup();
});

describe('groupReactions & ReactionBar', () => {
  it('gom nhóm đúng số lượng và trạng thái cảm xúc của chính mình', () => {
    const groups = groupReactions(
      [
        { emoji: '👍', userId: BOB_ID },
        { emoji: '❤️', userId: ME_ID },
        { emoji: '👍', userId: ME_ID },
      ],
      ME_ID,
    );
    expect(groups).toEqual([
      { emoji: '👍', count: 2, mine: true },
      { emoji: '❤️', count: 1, mine: true },
    ]);
  });

  it('hiển thị badge cảm xúc với aria-pressed và gọi onToggle khi bấm', () => {
    const onToggle = vi.fn();
    render(
      <ReactionBar
        reactions={[
          { emoji: '👍', userId: ME_ID },
          { emoji: '😂', userId: BOB_ID },
        ]}
        meId={ME_ID}
        mine={false}
        onToggle={onToggle}
      />,
    );

    const thumbs = screen.getByRole('button', { name: labels.chat.reactionLabel('👍', 1) });
    const laugh = screen.getByRole('button', { name: labels.chat.reactionLabel('😂', 1) });
    expect(thumbs).toHaveAttribute('aria-pressed', 'true');
    expect(laugh).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(laugh);
    expect(onToggle).toHaveBeenCalledWith('😂');
  });

  it('ReactionPickerButton mở danh sách nhanh, chọn emoji và đóng khi nhấn Esc', () => {
    const onReact = vi.fn();
    render(<ReactionPickerButton mine={false} onReact={onReact} />);

    const trigger = screen.getByRole('button', { name: labels.chat.react });
    fireEvent.click(trigger);
    expect(screen.getByRole('menu', { name: labels.chat.react })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('menuitem', { name: '🔥' }));
    expect(onReact).toHaveBeenCalledWith('🔥');
    expect(screen.queryByRole('menu', { name: labels.chat.react })).toBeNull();

    fireEvent.click(trigger);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu', { name: labels.chat.react })).toBeNull();
  });
});

describe('MessageBubble với cảm xúc', () => {
  it('hiển thị cảm xúc và nút thả cảm xúc cho tin bình thường; ẩn với tin đã thu hồi', () => {
    const onReact = vi.fn();
    const activeMsg = message('6720a1b2c3d4e5f601234688', {
      senderId: BOB_ID,
      content: 'Tuyệt vời!',
      reactions: [{ emoji: '❤️', userId: BOB_ID }],
    });
    const { rerender } = render(
      <MessageBubble
        message={activeMsg}
        replyTo={null}
        meId={ME_ID}
        mine={false}
        first
        last
        showName={false}
        status={null}
        editing={false}
        onEdit={vi.fn()}
        onRecall={() => Promise.resolve(true)}
        onReply={vi.fn()}
        onReact={onReact}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: labels.chat.reactionLabel('❤️', 1) }));
    expect(onReact).toHaveBeenCalledWith(activeMsg, '❤️');

    rerender(
      <MessageBubble
        message={{ ...activeMsg, content: null, recalledAt: new Date().toISOString() }}
        replyTo={null}
        meId={ME_ID}
        mine={false}
        first
        last
        showName={false}
        status={null}
        editing={false}
        onEdit={vi.fn()}
        onRecall={() => Promise.resolve(true)}
        onReply={vi.fn()}
        onReact={onReact}
      />,
    );
    expect(screen.queryByRole('button', { name: labels.chat.react })).toBeNull();
    expect(screen.queryByRole('button', { name: labels.chat.reactionLabel('❤️', 1) })).toBeNull();
  });
});
