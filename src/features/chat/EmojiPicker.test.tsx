import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { vi as labels } from '../../i18n/vi';
import { Composer } from './Composer';
import { EmojiPicker } from './EmojiPicker';

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

describe('EmojiPicker', () => {
  it('mở bảng chọn, chuyển nhóm và trả về emoji đã chọn', () => {
    const onSelect = vi.fn();
    render(<EmojiPicker onSelect={onSelect} />);

    const trigger = screen.getByRole('button', { name: labels.chat.emojiPicker });
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(trigger);
    expect(screen.getByRole('dialog', { name: labels.chat.emojiPicker })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '😀' }));
    expect(onSelect).toHaveBeenCalledWith('😀');

    fireEvent.click(screen.getByRole('tab', { name: labels.chat.emojiCategories.gestures }));
    fireEvent.click(screen.getByRole('button', { name: '👍' }));
    expect(onSelect).toHaveBeenCalledWith('👍');
  });

  it('đóng bảng chọn khi nhấn Escape hoặc bấm ra ngoài', () => {
    render(
      <div>
        <button type="button">Bên ngoài</button>
        <EmojiPicker onSelect={vi.fn()} />
      </div>,
    );

    const trigger = screen.getByRole('button', { name: labels.chat.emojiPicker });
    fireEvent.click(trigger);
    expect(screen.getByRole('dialog')).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(trigger);
    expect(screen.getByRole('dialog')).toBeTruthy();

    fireEvent.mouseDown(screen.getByRole('button', { name: 'Bên ngoài' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('Composer với EmojiPicker', () => {
  it('chèn emoji vào ô nhập tin và cho phép gửi', () => {
    const onSend = vi.fn().mockResolvedValue(true);
    render(
      <Composer
        conversationId="conv-emoji-1"
        editing={null}
        replyingTo={null}
        lastEditable={null}
        uploading={false}
        onSend={onSend}
        onSendFile={vi.fn().mockResolvedValue(true)}
        onStartEdit={vi.fn()}
        onSaveEdit={vi.fn().mockResolvedValue(true)}
        onCancelEdit={vi.fn()}
        onCancelReply={vi.fn()}
      />,
    );

    const input = screen.getByLabelText<HTMLTextAreaElement>(labels.chat.composerLabel);
    fireEvent.change(input, { target: { value: 'Xin chào ' } });
    input.setSelectionRange(9, 9);

    fireEvent.click(screen.getByRole('button', { name: labels.chat.emojiPicker }));
    fireEvent.click(screen.getByRole('button', { name: '😀' }));

    expect(input.value).toBe('Xin chào 😀');

    fireEvent.click(screen.getByRole('button', { name: labels.chat.send }));
    expect(onSend).toHaveBeenCalledWith('Xin chào 😀', null);
  });
});
