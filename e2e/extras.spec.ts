// e2e/extras.spec.ts — lịch sử nhiều trang (cursor), tìm tin nhắn, gửi tệp, mất mạng rồi gửi lại, chặn/bỏ chặn,
// trưởng nhóm thêm thành viên.
import { expect, test } from '@playwright/test';
import { io } from 'socket.io-client';
import { errorMessage } from '../src/i18n/errors';
import { vi as t } from '../src/i18n/vi';
import { api, newUser, openParty, registerViaApi, type Party, type RegisteredUser } from './fixtures';

const BACKEND = process.env.HUSTALO_API_TARGET ?? 'http://localhost:5000';
const parties: Party[] = [];
const log = (p: Party) => p.page.getByRole('log', { name: t.chat.messagesLog });
test.afterEach(async () => {
  await Promise.all(parties.splice(0).map((p) => p.ctx.close()));
});

/** Gửi lần lượt `texts` bằng message:send qua Socket.IO (server không có REST gửi tin; tối đa 20 tin/10 s mỗi người). */
async function sendMany(user: RegisteredUser, conversationId: string, texts: string[]): Promise<void> {
  const socket = io(BACKEND, { auth: { token: user.accessToken }, transports: ['websocket'] });
  try {
    // Server chỉ đăng ký handler sau khi phát presence:list (src/lib/socket/ready.ts).
    await new Promise<void>((resolve) => {
      socket.once('presence:list', () => {
        resolve();
      });
    });
    for (const content of texts) {
      const ack = (await socket.timeout(10_000).emitWithAck('message:send', {
        conversationId,
        type: 'TEXT',
        content,
        clientMessageId: crypto.randomUUID(),
      })) as { ok: boolean };
      expect(ack.ok).toBe(true);
    }
  } finally {
    socket.disconnect();
  }
}

test('lịch sử 2 trang, tìm tin, gửi tệp, mất mạng rồi gửi lại, chặn/bỏ chặn', async ({ browser, request }) => {
  const a = await registerViaApi(request, newUser('Alice'));
  const b = await registerViaApi(request, newUser('Bob'));
  const { conversation } = await api<{ conversation: { _id: string } }>(request, a, 'POST', '/conversations/direct', {
    userId: b.id,
  });
  const range = (from: number, count: number) =>
    Array.from({ length: count }, (_, i) => `tin số ${String(from + i).padStart(2, '0')}`);
  // Giữ số tin khởi tạo của Alice < 20 (ngưỡng rate-limit 20 tin / 10 s) để bước gửi tệp ngay sau không bị chặn.
  await sendMany(a, conversation._id, range(1, 16));
  await sendMany(b, conversation._id, range(17, 18));

  const alice = await openParty(browser, a, `/chats/${conversation._id}`);
  const bob = await openParty(browser, b, `/chats/${conversation._id}`);
  parties.push(alice, bob);

  // Trang đầu 30 tin mới nhất; cuộn lên đầu → GET …/messages?cursor= tải phần còn lại, không trùng tin.
  await expect(log(alice).getByText('tin số 34')).toBeVisible();
  await expect(log(alice).getByText('tin số 01')).toHaveCount(0);
  await log(alice).hover();
  await alice.page.mouse.wheel(0, -20_000);
  await expect(log(alice).getByText('tin số 01')).toHaveCount(1);
  await expect(log(alice).getByRole('article')).toHaveCount(34);

  // Tìm tin (GET …/messages/search?q=; server tìm theo từng từ bằng $text, nhiều từ = HOẶC) → bấm kết quả nhảy tới tin.
  await alice.page.getByRole('button', { name: t.chat.searchMessages }).click();
  await alice.page.getByPlaceholder(t.chat.searchMessages).fill('05');
  const results = alice.page.getByRole('list', { name: t.chat.searchResults });
  await expect(results.getByRole('listitem')).toHaveCount(1);
  await results.getByRole('button').click();
  await expect(log(alice).getByText('tin số 05')).toBeInViewport();

  // Tệp không phải ảnh: Bob nhận liên kết tải xuống và tải được đúng nội dung.
  await alice.page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'ghi-chu.txt', mimeType: 'text/plain', buffer: Buffer.from('noi dung tep') });
  const link = bob.page.getByRole('link', { name: t.chat.downloadFile('ghi-chu.txt') });
  await expect(link).toBeVisible();
  const file = await request.get((await link.getAttribute('href')) ?? '');
  expect(await file.text()).toBe('noi dung tep');

  // Mất mạng: tin nằm trong hàng đợi, có mạng lại thì tự gửi đúng một lần.
  await alice.ctx.setOffline(true);
  await expect(alice.page.getByText(t.connection.offline).first()).toBeVisible();
  await alice.page.getByLabel(t.chat.composerLabel).fill('gửi lúc mất mạng');
  await alice.page.getByLabel(t.chat.composerLabel).press('Enter');
  await alice.ctx.setOffline(false);
  await expect(log(bob).getByText('gửi lúc mất mạng')).toHaveCount(1, { timeout: 30_000 });
  await expect(log(alice).getByText('gửi lúc mất mạng')).toHaveCount(1);

  // Chặn / bỏ chặn (POST, DELETE /friendships/users/:id/block).
  const menu = alice.page.getByRole('button', { name: t.chat.roomOptions, exact: true });
  await menu.click();
  await alice.page.getByRole('menuitem', { name: t.chat.block, exact: true }).click();
  await alice.page.getByRole('button', { name: t.chat.block, exact: true }).click();
  await expect(alice.page.getByText(t.friends.blocked)).toBeVisible();
  // Đang chặn: Bob không gửi được tin và không gọi được; Alice không nhận gì.
  await bob.page.getByLabel(t.chat.composerLabel).fill('tin lúc bị chặn');
  await bob.page.getByLabel(t.chat.composerLabel).press('Enter');
  await expect(bob.page.getByText(errorMessage('USER_BLOCKED'))).toBeVisible();
  await bob.page.getByRole('button', { name: t.calls.callVoice(a.displayName) }).click();
  await expect(bob.page.getByText(t.calls.inviteError.USER_BLOCKED).first()).toBeVisible();
  await expect(log(alice).getByText('tin lúc bị chặn')).toHaveCount(0);
  expect(alice.callEvents).toEqual([]);
  await menu.click();
  await alice.page.getByRole('menuitem', { name: t.chat.unblock }).click();
  await expect(alice.page.getByText(t.friends.unblocked)).toBeVisible();
  // Bỏ chặn: "Thử lại" gửi được tin cũ.
  await bob.page.getByRole('button', { name: t.chat.retry }).click();
  await expect(log(alice).getByText('tin lúc bị chặn')).toHaveCount(1);

  // Điện thoại 390 px: tên người chat 1-1 không bị các nút che; tìm tin nằm trong menu ⋯.
  await bob.page.setViewportSize({ width: 390, height: 844 });
  const title = bob.page.getByRole('heading', { name: a.displayName });
  await expect.poll(async () => (await title.boundingBox())?.width ?? 0).toBeGreaterThan(110);
  await bob.page.getByRole('button', { name: t.chat.roomOptions, exact: true }).click();
  await bob.page.getByRole('menuitem', { name: t.chat.searchMessages }).click();
  await expect(bob.page.getByPlaceholder(t.chat.searchMessages)).toBeVisible();
});

test('trưởng nhóm thêm thành viên → người mới nhận tin của nhóm', async ({ browser, request }) => {
  const users: RegisteredUser[] = [];
  for (const n of ['Alice', 'Bob', 'Carol', 'Dave']) users.push(await registerViaApi(request, newUser(n)));
  const [a, b, c, d] = users as [RegisteredUser, RegisteredUser, RegisteredUser, RegisteredUser];
  const { conversation } = await api<{ conversation: { _id: string } }>(request, a, 'POST', '/conversations/group', {
    name: 'Nhóm thêm người',
    memberIds: [b.id, c.id],
  });
  const alice = await openParty(browser, a, `/chats/${conversation._id}`);
  const dave = await openParty(browser, d);
  parties.push(alice, dave);

  await alice.page.getByRole('button', { name: t.chat.roomOptions, exact: true }).click();
  await alice.page.getByRole('menuitem', { name: t.groups.manageMembers }).click();
  const dialog = alice.page.getByRole('dialog');
  await dialog.getByRole('button', { name: t.groups.addMembers }).click();
  await dialog.getByPlaceholder(t.groups.searchUsers).fill(d.username);
  await dialog.getByRole('checkbox', { name: new RegExp(d.displayName) }).check();
  await dialog.getByRole('button', { name: t.groups.addMembers }).click();
  await expect(alice.page.getByText(t.groups.added(1))).toBeVisible();
  await expect(alice.page.getByRole('list', { name: t.groups.members(4) })).toBeVisible();

  // conversation:member_added → nhóm xuất hiện ở Dave không cần tải lại; chờ khung tin của Dave tải xong trước khi Alice gửi.
  await dave.page.getByRole('link', { name: /Nhóm thêm người/ }).click();
  await expect(log(dave)).toBeVisible();
  await alice.page.keyboard.press('Escape');
  await alice.page.getByLabel(t.chat.composerLabel).fill('Chào Dave');
  await alice.page.getByLabel(t.chat.composerLabel).press('Enter');
  await expect(log(dave).getByText('Chào Dave')).toBeVisible();
});
