import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { vi as labels } from '../../i18n/vi';
import { BOB_ID, message } from '../../test/fixtures';
import { ImageLightbox } from './ImageLightbox';
import { MessageContent } from './MessageContent';

afterEach(() => {
  cleanup();
});

describe('ImageLightbox', () => {
  it('hỗ trợ phóng to, thu nhỏ, đặt lại 100% và nhấp đúp chuyển 200%', () => {
    render(<ImageLightbox src="/uploads/anh.png" name="anh.png" onClose={vi.fn()} />);

    expect(screen.getByRole('dialog', { name: 'anh.png' })).toBeInTheDocument();
    expect(screen.getByText('100%')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: labels.chat.lightbox.zoomIn }));
    expect(screen.getByText('125%')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: labels.chat.lightbox.zoomOut }));
    expect(screen.getByText('100%')).toBeInTheDocument();

    fireEvent.keyDown(document, { key: '+' });
    expect(screen.getByText('125%')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: labels.chat.lightbox.resetZoom }));
    expect(screen.getByText('100%')).toBeInTheDocument();

    const img = screen.getByRole('img', { name: 'anh.png' });
    fireEvent.doubleClick(img);
    expect(screen.getByText('200%')).toBeInTheDocument();

    fireEvent.keyDown(document, { key: '0' });
    expect(screen.getByText('100%')).toBeInTheDocument();

    expect(screen.getByRole('link', { name: labels.chat.lightbox.download })).toHaveAttribute('download', 'anh.png');
    expect(screen.getByRole('link', { name: labels.chat.lightbox.openInNewTab })).toHaveAttribute('target', '_blank');
  });

  it('đóng khi nhấn Esc, nút Đóng hoặc nền tối; không đóng khi bấm vào ảnh', () => {
    const onClose = vi.fn();
    render(<ImageLightbox src="/uploads/anh.png" name="anh.png" onClose={onClose} />);

    fireEvent.click(screen.getByRole('img', { name: 'anh.png' }));
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('dialog', { name: 'anh.png' }));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByRole('button', { name: labels.chat.lightbox.close }));
    expect(onClose).toHaveBeenCalledTimes(3);
  });
});

describe('MessageContent tích hợp ImageLightbox', () => {
  it('bấm chuột trái vào ảnh mở lightbox; đóng lại thì ẩn dialog', () => {
    const m = message('6720a1b2c3d4e5f601234699', {
      senderId: BOB_ID,
      type: 'IMAGE',
      content: null,
      file: { url: '/uploads/photo.jpg', name: 'photo.jpg', mimeType: 'image/jpeg', size: 4096 },
    });
    render(<MessageContent m={m} mine={false} />);

    const link = screen.getByRole('link', { name: labels.chat.openImage('photo.jpg') });
    fireEvent.click(link, { ctrlKey: true });
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(link);
    expect(screen.getByRole('dialog', { name: 'photo.jpg' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: labels.chat.lightbox.close }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
