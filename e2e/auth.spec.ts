// e2e/auth.spec.ts — đăng ký, giữ phiên khi tải lại, đổi hồ sơ, đăng xuất, đăng nhập (sai rồi đúng) qua UI thật.
import { expect, test } from '@playwright/test';
import { vi as t } from '../src/i18n/vi';
import { newUser } from './fixtures';

// PNG 1×1 hợp lệ.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

test('đăng ký → /chats; tải lại vẫn đăng nhập; đổi tên + ảnh đại diện; đăng xuất; đăng nhập sai rồi đúng', async ({
  page,
}) => {
  const u = newUser('Auth');
  await page.goto('/register');
  await page.getByLabel(t.auth.email).fill(u.email);
  await page.getByLabel(t.auth.username).fill(u.username);
  await page.getByLabel(t.auth.displayName).fill(u.displayName);
  await page.getByLabel(t.auth.password, { exact: true }).fill(u.password);
  await page.getByLabel(t.auth.confirmPassword).fill(u.password);
  await page.getByRole('button', { name: t.auth.submitRegister }).click();
  await expect(page).toHaveURL(/\/chats$/);
  await expect(page.getByText(t.conversations.empty)).toBeVisible();

  // Refresh token chỉ nằm trong cookie HttpOnly: JavaScript của trang và localStorage không thấy.
  const refreshCookie = async () => (await page.context().cookies()).find((c) => c.name === 'hustalo_rt');
  const first = await refreshCookie();
  expect(first).toMatchObject({ httpOnly: true, sameSite: 'Strict', path: '/api/v1/auth' });
  const visible = await page.evaluate(() => document.cookie + JSON.stringify(localStorage));
  expect(visible).not.toContain(first?.value);

  // Tải lại: access token chỉ ở RAM → client dùng refresh token để khôi phục phiên, server xoay cookie.
  await page.reload();
  await expect(page).toHaveURL(/\/chats$/);
  await expect(page.getByText(t.conversations.empty)).toBeVisible();

  expect((await refreshCookie())?.value).not.toBe(first?.value);

  // Hồ sơ: GET /users/me → PATCH /users/me.
  await page.getByRole('button', { name: t.conversations.settings }).click();
  await expect(page).toHaveURL(/\/settings/);
  const name = page.getByLabel(t.settings.profile.displayName);
  await expect(name).toHaveValue(u.displayName);
  await name.fill(`${u.displayName} mới`);
  await page.getByRole('button', { name: t.common.save }).click();
  await expect(page.getByText(t.settings.saved)).toBeVisible();

  // Ảnh đại diện: POST /users/me/avatar (multipart, field `avatar`) → ảnh tải từ /uploads qua proxy.
  await page.locator('input[type="file"]').setInputFiles({ name: 'avatar.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.getByText(t.settings.profile.avatarUpdated)).toBeVisible();
  const avatar = page.locator('main img[src*="/uploads/"]').first();
  await expect(avatar).toBeVisible();
  expect(await avatar.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);

  await page.getByRole('button', { name: t.settings.logout }).click();
  await expect(page).toHaveURL(/\/login/);
  expect(await refreshCookie()).toBeUndefined();

  await page.getByLabel(t.auth.email).fill(u.email);
  await page.getByLabel(t.auth.password, { exact: true }).fill('SaiMatKhau123');
  await page.getByRole('button', { name: t.auth.submitLogin }).click();
  await expect(page.getByText(t.auth.invalidCredentials)).toBeVisible();

  await page.getByLabel(t.auth.password, { exact: true }).fill(u.password);
  await page.getByRole('button', { name: t.auth.submitLogin }).click();
  await expect(page).toHaveURL(/\/chats$/);
  await page.getByRole('button', { name: t.conversations.settings }).click();
  await expect(page.getByLabel(t.settings.profile.displayName)).toHaveValue(`${u.displayName} mới`);
});

test('đăng ký trùng email → thông báo lỗi của server', async ({ page, request }) => {
  const u = newUser('Dup');
  const res = await request.post('/api/v1/auth/register', {
    data: { email: u.email, username: u.username, displayName: u.displayName, password: u.password },
  });
  expect(res.status()).toBe(201);
  await page.goto('/register');
  await page.getByLabel(t.auth.email).fill(u.email);
  await page.getByLabel(t.auth.username).fill(`${u.username}x`);
  await page.getByLabel(t.auth.displayName).fill(u.displayName);
  await page.getByLabel(t.auth.password, { exact: true }).fill(u.password);
  await page.getByLabel(t.auth.confirmPassword).fill(u.password);
  await page.getByRole('button', { name: t.auth.submitRegister }).click();
  await expect(page.getByText(t.auth.emailTaken)).toBeVisible();
});
