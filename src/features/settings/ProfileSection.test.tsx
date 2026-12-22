import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { vi as t } from '../../i18n/vi';
import { DISPLAY_NAME_MAX, MAX_IMAGE_SIZE_BYTES } from '../../lib/api/contract';
import { useAuthStore } from '../../stores/auth.store';
import { useUiStore } from '../../stores/ui.store';
import { calledPath, errorResponse, okResponse, rawUser, requestBody, urlOf, userMe } from '../../test/fixtures';
import { renderPage } from '../../test/render';
import { ProfileSection } from './ProfileSection';

const nameInput = () => screen.getByLabelText(t.settings.profile.displayName);
const usernameInput = () => screen.getByLabelText(t.settings.profile.username);
const save = () => {
  fireEvent.click(screen.getByRole('button', { name: t.common.save }));
};
const patchIndex = (mock: { mock: { calls: unknown[][] } }) =>
  mock.mock.calls.findIndex(
    ([u, init]) => urlOf(u).endsWith('/users/me') && (init as RequestInit | undefined)?.method === 'PATCH',
  );

describe('ProfileSection', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let patchReply: () => Promise<Response>;

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    useAuthStore.setState({ accessToken: 'tok', user: userMe(), bootstrapped: true });
    useUiStore.setState({ toasts: [] });
    patchReply = () => Promise.resolve(okResponse(rawUser({ displayName: 'Alice Mới' })));
    fetchMock.mockImplementation((input, init) => {
      const url = urlOf(input);
      if (url.endsWith('/users/me') && init?.method === 'PATCH') return patchReply();
      if (url.endsWith('/users/me/avatar') && init?.method === 'DELETE') {
        return Promise.resolve(okResponse(rawUser({ avatarUrl: null })));
      }
      if (url.endsWith('/users/me/avatar')) {
        return Promise.resolve(okResponse(rawUser({ avatarUrl: '/uploads/avatar.png' })));
      }
      if (url.endsWith('/users/me')) return Promise.resolve(okResponse(rawUser()));
      return Promise.resolve(errorResponse(404, 'NOT_FOUND'));
    });
  });
  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });

  it('hiển thị hồ sơ từ GET /users/me; tên người dùng sửa được, email chỉ đọc', async () => {
    renderPage(<ProfileSection />, { path: '/settings/profile' });
    expect(await screen.findByDisplayValue('Alice Nguyễn')).toBe(nameInput());
    expect(usernameInput()).not.toHaveAttribute('readonly');
    expect(screen.getByLabelText(t.settings.profile.email)).toHaveAttribute('readonly');
    expect(calledPath(fetchMock, 0)).toBe('/users/me');
  });

  it(`displayName ${DISPLAY_NAME_MAX + 1} ký tự → lỗi dưới trường, không gọi PATCH`, async () => {
    renderPage(<ProfileSection />, { path: '/settings/profile' });
    await screen.findByDisplayValue('Alice Nguyễn');
    fireEvent.change(nameInput(), { target: { value: 'a'.repeat(DISPLAY_NAME_MAX + 1) } });
    save();
    expect(screen.getByText(t.auth.displayNameTooLong)).toBeInTheDocument();
    expect(patchIndex(fetchMock)).toBe(-1);
  });

  it('lưu tên mới → PATCH /users/me chỉ trường đổi, cập nhật store, toast "Đã lưu thay đổi"', async () => {
    renderPage(<ProfileSection />, { path: '/settings/profile' });
    await screen.findByDisplayValue('Alice Nguyễn');
    fireEvent.change(nameInput(), { target: { value: 'Alice Mới' } });
    save();
    await waitFor(() => {
      expect(useAuthStore.getState().user?.displayName).toBe('Alice Mới');
    });
    expect(requestBody(fetchMock, patchIndex(fetchMock))).toEqual({ displayName: 'Alice Mới' });
    expect(useUiStore.getState().toasts[0]).toMatchObject({ tone: 'success', text: t.settings.saved });
  });

  it('đổi username trùng → 409 USERNAME_ALREADY_EXISTS hiện dưới trường', async () => {
    patchReply = () => Promise.resolve(errorResponse(409, 'USERNAME_ALREADY_EXISTS'));
    renderPage(<ProfileSection />, { path: '/settings/profile' });
    await screen.findByDisplayValue('Alice Nguyễn');
    fireEvent.change(usernameInput(), { target: { value: 'Bob_1' } });
    save();
    expect(await screen.findByText(t.auth.usernameTaken)).toBeInTheDocument();
    expect(requestBody(fetchMock, patchIndex(fetchMock))).toEqual({ username: 'bob_1' });
  });

  it('VALIDATION_ERROR (path mảng) từ server → lỗi dưới trường tương ứng', async () => {
    patchReply = () =>
      Promise.resolve(
        errorResponse(400, 'VALIDATION_ERROR', { details: [{ path: ['displayName'], message: 'Invalid' }] }),
      );
    renderPage(<ProfileSection />, { path: '/settings/profile' });
    await screen.findByDisplayValue('Alice Nguyễn');
    fireEvent.change(nameInput(), { target: { value: 'Alice Khác' } });
    save();
    expect(await screen.findByText(t.common.required)).toBeInTheDocument();
    expect(nameInput()).toHaveAttribute('aria-invalid', 'true');
  });

  it('đổi ảnh đại diện → POST /users/me/avatar (multipart field avatar), cập nhật store', async () => {
    const { container } = renderPage(<ProfileSection />, { path: '/settings/profile' });
    await screen.findByDisplayValue('Alice Nguyễn');
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    const file = new File(['png'], 'a.png', { type: 'image/png' });
    fireEvent.change(input as HTMLInputElement, { target: { files: [file] } });
    await waitFor(() => {
      expect(useAuthStore.getState().user?.avatarUrl).toBe('/uploads/avatar.png');
    });
    const i = fetchMock.mock.calls.findIndex(([u]) => urlOf(u).endsWith('/users/me/avatar'));
    const body = fetchMock.mock.calls[i]?.[1]?.body as FormData;
    expect(body.get('avatar')).toBeInstanceOf(File);
    expect(useUiStore.getState().toasts.at(-1)?.text).toBe(t.settings.profile.avatarUpdated);
  });

  const big = () => {
    const f = new File(['x'], 'big.png', { type: 'image/png' });
    Object.defineProperty(f, 'size', { value: MAX_IMAGE_SIZE_BYTES + 1 });
    return f;
  };
  it.each([
    ['không phải image/*', () => new File(['x'], 'a.txt', { type: 'text/plain' }), t.settings.profile.avatarNotImage],
    ['quá 10 MB', big, t.settings.profile.avatarTooLarge],
  ])('ảnh %s → toast lỗi, không tải lên', async (_name, make, text) => {
    const { container } = renderPage(<ProfileSection />, { path: '/settings/profile' });
    await screen.findByDisplayValue('Alice Nguyễn');
    const input = container.querySelector<HTMLInputElement>('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [make()] } });
    expect(useUiStore.getState().toasts.at(-1)?.text).toBe(text);
    expect(fetchMock.mock.calls.some(([u]) => urlOf(u).endsWith('/avatar'))).toBe(false);
  });

  it('nút Lưu bị disable khi chưa sửa và bật khi đổi tên; bấm Xóa ảnh đại diện gọi DELETE /users/me/avatar', async () => {
    useAuthStore.setState({ accessToken: 'tok', user: userMe({ avatarUrl: '/uploads/old.png' }), bootstrapped: true });
    fetchMock.mockImplementation((input, init) => {
      const url = urlOf(input);
      if (url.endsWith('/users/me/avatar') && init?.method === 'DELETE') {
        return Promise.resolve(okResponse(rawUser({ avatarUrl: null })));
      }
      if (url.endsWith('/users/me')) return Promise.resolve(okResponse(rawUser({ avatarUrl: '/uploads/old.png' })));
      return Promise.resolve(errorResponse(404, 'NOT_FOUND'));
    });

    renderPage(<ProfileSection />, { path: '/settings/profile' });
    await screen.findByDisplayValue('Alice Nguyễn');

    const saveBtn = screen.getByRole('button', { name: t.common.save });
    expect(saveBtn).toBeDisabled();
    fireEvent.change(nameInput(), { target: { value: 'Alice Đổi Tên' } });
    expect(saveBtn).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: t.settings.profile.removeAvatar }));
    await waitFor(() => {
      expect(useAuthStore.getState().user?.avatarUrl).toBeNull();
    });
    expect(useUiStore.getState().toasts.at(-1)?.text).toBe(t.settings.profile.avatarRemoved);
  });
});
