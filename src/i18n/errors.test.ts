import { describe, expect, it } from 'vitest';
import { ERROR_MESSAGES, UNKNOWN_ERROR_MESSAGE, errorMessage } from './errors';

describe('i18n/errors', () => {
  it('mọi mã lỗi của server có chuỗi tiếng Việt không rỗng, không chứa thuật ngữ kỹ thuật', () => {
    for (const msg of Object.values(ERROR_MESSAGES)) {
      expect(msg.length).toBeGreaterThan(0);
      expect(msg).not.toMatch(/token|HTTP|ICE|\d{3}/i);
      expect(msg).not.toContain('!');
    }
  });

  it('bao phủ các mã lỗi chính của hustalo-server', () => {
    for (const code of [
      'INVALID_CREDENTIALS',
      'EMAIL_ALREADY_EXISTS',
      'USERNAME_ALREADY_EXISTS',
      'CONVERSATION_FORBIDDEN',
      'OWNER_REQUIRED',
      'EDIT_WINDOW_EXPIRED',
      'RECALL_WINDOW_EXPIRED',
      'FILE_TYPE_NOT_ALLOWED',
      'REQUEST_EXISTS',
      'ALREADY_FRIENDS',
      'RATE_LIMITED',
    ]) {
      expect(errorMessage(code)).not.toBe(UNKNOWN_ERROR_MESSAGE);
    }
  });

  it('mã không biết → "Đã có lỗi xảy ra. Vui lòng thử lại."', () => {
    expect(UNKNOWN_ERROR_MESSAGE).toBe('Đã có lỗi xảy ra. Vui lòng thử lại.');
    expect(errorMessage('MA_LA')).toBe(UNKNOWN_ERROR_MESSAGE);
    expect(errorMessage(undefined)).toBe(UNKNOWN_ERROR_MESSAGE);
    expect(errorMessage('OWNER_REQUIRED')).toBe(ERROR_MESSAGES.OWNER_REQUIRED);
  });
});
