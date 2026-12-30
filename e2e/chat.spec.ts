// e2e/chat.spec.ts — nhắn tin realtime giữa hai trình duyệt: tìm người dùng → mở DIRECT, gửi/nhận, đang soạn,
// đã xem, trả lời, sửa, thu hồi, gửi ảnh, trạng thái online/offline.
import { expect, test } from '@playwright/test';
import { vi as t } from '../src/i18n/vi';
import { newUser, openParty, registerViaApi, type Party } from './fixtures';

const parties: Party[] = [];
/** Khung tin nhắn của phòng đang mở (danh sách hội thoại bên trái cũng hiện tin cuối). */
const log = (p: Party) => p.page.getByRole('log', { name: t.chat.messagesLog });
test.afterEach(async () => {
  await Promise.all(parties.splice(0).map((p) => p.ctx.close()));
});

// PNG 1×1 hợp lệ.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

test('DIRECT realtime: tìm → nhắn, đang soạn, đã xem, trả lời, sửa, thu hồi, ảnh, online/offline', async ({
  browser,
  request,
}) => {
  const a = await registerViaApi(request, newUser('Alice'));
  const b = await registerViaApi(request, newUser('Bob'));
  const alice = await openParty(browser, a);
  const bob = await openParty(browser, b);
  parties.push(alice, bob);

  // Alice tìm Bob theo username (GET /users?keyword=) → bấm → POST /conversations/direct → vào phòng.
  await alice.page.getByLabel(t.conversations.search).fill(b.username);
  await alice.page
    .getByRole('region', { name: t.conversations.sectionUsers })
    .getByRole('button', { name: new RegExp(b.displayName) })
    .click();
  await expect(alice.page).toHaveURL(/\/chats\/[a-f0-9]{24}$/);
  // Bob đang online (presence:list).
  await expect(alice.page.getByRole('region', { name: b.displayName }).getByText(t.presence.online)).toBeVisible();

  const composer = alice.page.getByLabel(t.chat.composerLabel);
  await composer.fill('Xin chào Bob');
  await composer.press('Enter');

  // Bob: hội thoại mới xuất hiện trong danh sách nhờ message:new → mở.
  const bobItem = bob.page.getByRole('link', { name: new RegExp(a.displayName) });
  await expect(bobItem).toBeVisible();
  await bobItem.click();
  await expect(log(bob).getByText('Xin chào Bob')).toBeVisible();

  // Bob mở phòng → message:seen → Alice thấy "Đã xem".
  await expect(alice.page.getByRole('img', { name: t.chat.status.READ })).toBeVisible();

  // Đang soạn (typing:start/stop).
  await bob.page.getByLabel(t.chat.composerLabel).pressSequentially('đang gõ');
  const aliceHeader = alice.page.getByRole('region', { name: b.displayName });
  await expect(aliceHeader.getByText(t.typing.direct)).toBeVisible();
  await expect(alice.page.getByTestId('typing-preview')).toBeVisible(); // cả dòng hội thoại trong danh sách
  await bob.page.getByLabel(t.chat.composerLabel).fill('');
  await expect(aliceHeader.getByText(t.typing.direct)).toBeHidden();

  // Bob trả lời tin của Alice (replyTo).
  const aliceMsgOnBob = log(bob).getByRole('article').filter({ hasText: 'Xin chào Bob' });
  await aliceMsgOnBob.hover();
  await aliceMsgOnBob.getByRole('button', { name: t.chat.messageActions }).click();
  await bob.page.getByRole('menuitem', { name: t.chat.reply }).click();
  await expect(bob.page.getByText(t.chat.replyingTo(a.displayName))).toBeVisible();
  await bob.page.getByLabel(t.chat.composerLabel).fill('Chào Alice');
  await bob.page.getByLabel(t.chat.composerLabel).press('Enter');
  const reply = log(alice).getByRole('article').filter({ hasText: 'Chào Alice' });
  await expect(reply).toBeVisible();
  await expect(reply).toContainText('Xin chào Bob'); // trích dẫn tin gốc

  // Alice sửa tin của mình (PATCH /messages/:id → message:updated).
  const mine = log(alice).getByRole('article').filter({ hasText: 'Xin chào Bob' }).first();
  await mine.hover();
  await mine.getByRole('button', { name: t.chat.messageActions }).click();
  await alice.page.getByRole('menuitem', { name: t.chat.edit }).click();
  await composer.fill('Xin chào Bob (đã sửa)');
  await composer.press('Enter');
  await expect(log(bob).getByText('Xin chào Bob (đã sửa)').first()).toBeVisible();
  await expect(log(bob).getByText(t.chat.edited).first()).toBeVisible();

  // Alice gửi rồi thu hồi một tin (POST /messages/:id/revoke → message:recalled).
  await composer.fill('tin sẽ thu hồi');
  await composer.press('Enter');
  await expect(log(bob).getByText('tin sẽ thu hồi')).toBeVisible();
  const recall = log(alice).getByRole('article').filter({ hasText: 'tin sẽ thu hồi' });
  await recall.hover();
  await recall.getByRole('button', { name: t.chat.messageActions }).click();
  await alice.page.getByRole('menuitem', { name: t.chat.recall }).click();
  await alice.page.getByRole('button', { name: t.chat.recall }).click(); // xác nhận
  await expect(log(bob).getByText(t.chat.revoked)).toBeVisible();
  await expect(log(bob).getByText('tin sẽ thu hồi')).toBeHidden();

  // Ảnh: POST /uploads → message:send type IMAGE.
  await alice.page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'cham.png', mimeType: 'image/png', buffer: PNG });
  await expect(bob.page.getByRole('link', { name: t.chat.openImage('cham.png') })).toBeVisible();

  // Bob đóng trình duyệt → presence:offline → Alice thấy "Vừa mới truy cập".
  await bob.ctx.close();
  await expect(alice.page.getByRole('region', { name: b.displayName }).getByText(t.presence.justNow)).toBeVisible({
    timeout: 15_000,
  });
});

test('bảng hành động và cảm xúc của tin nhận được không bị thanh bên / mép màn hình che', async ({
  browser,
  request,
}, testInfo) => {
  const a = await registerViaApi(request, newUser('Alice'));
  const b = await registerViaApi(request, newUser('Bob'));
  const alice = await openParty(browser, a);
  const bob = await openParty(browser, b);
  parties.push(alice, bob);

  await alice.page.getByLabel(t.conversations.search).fill(b.username);
  await alice.page
    .getByRole('region', { name: t.conversations.sectionUsers })
    .getByRole('button', { name: new RegExp(b.displayName) })
    .click();
  const composer = alice.page.getByLabel(t.chat.composerLabel);
  const long = 'tin nhắn dài '.repeat(12).trim();
  for (const text of ['ok', long]) {
    await composer.fill(text);
    await composer.press('Enter');
  }
  await bob.page.getByRole('link', { name: new RegExp(a.displayName) }).click();

  for (const [name, width, height] of [
    ['desktop', 1280, 720],
    ['mobile', 375, 667],
  ] as const) {
    await bob.page.setViewportSize({ width, height });
    for (const [kind, bubble] of [
      ['ngan', log(bob).getByRole('article').filter({ hasText: 'ok' })],
      ['dai', log(bob).getByRole('article').filter({ hasText: long })],
    ] as const) {
      for (const label of [t.chat.messageActions, t.chat.react]) {
        await bubble.hover();
        await bubble.getByRole('button', { name: label }).click();
        const items = bob.page.getByRole('menu', { name: label }).getByRole('menuitem');
        await expect(items.first()).toBeFocused();
        for (const item of await items.all()) {
          await expect(item).toBeInViewport({ ratio: 1 });
          await item.click({ trial: true }); // không bị phần tử khác che
        }
        await bob.page.screenshot({
          path: testInfo.outputPath(`${name}-${kind}-${label === t.chat.react ? 'react' : 'menu'}.png`),
        });
        await bob.page.keyboard.press('Escape');
        await expect(items).toHaveCount(0);
      }
    }
  }
});
