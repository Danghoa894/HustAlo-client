// e2e/group.spec.ts — nhóm: tạo qua UI (POST /conversations/group), nhắn tin tới 2 thành viên, đổi tên (PATCH),
// trưởng nhóm xóa thành viên (DELETE → conversation:member_removed).
import { expect, test } from '@playwright/test';
import { vi as t } from '../src/i18n/vi';
import { newUser, openParty, registerViaApi, type Party } from './fixtures';

const parties: Party[] = [];
const log = (p: Party) => p.page.getByRole('log', { name: t.chat.messagesLog });
test.afterEach(async () => {
  await Promise.all(parties.splice(0).map((p) => p.ctx.close()));
});

test('tạo nhóm 3 người, nhắn realtime, đổi tên, xóa thành viên', async ({ browser, request }) => {
  const a = await registerViaApi(request, newUser('Alice'));
  const b = await registerViaApi(request, newUser('Bob'));
  const c = await registerViaApi(request, newUser('Carol'));
  const alice = await openParty(browser, a);
  const bob = await openParty(browser, b);
  const carol = await openParty(browser, c);
  parties.push(alice, bob, carol);

  await alice.page.getByRole('button', { name: t.conversations.newChat }).click();
  await alice.page.getByRole('button', { name: t.conversations.createGroup }).click();
  const dialog = alice.page.getByRole('dialog', { name: t.groups.create });
  await dialog.getByLabel(t.groups.title).fill('Nhóm E2E');
  const create = dialog.getByRole('button', { name: t.groups.create });
  for (const u of [b, c]) {
    await dialog.getByPlaceholder(t.groups.searchUsers).fill(u.username);
    await dialog.getByRole('checkbox', { name: new RegExp(u.displayName) }).check();
  }
  await expect(dialog.getByText(t.groups.selected(2, 49))).toBeVisible();
  await create.click();
  await expect(alice.page).toHaveURL(/\/chats\/[a-f0-9]{24}$/);
  await expect(alice.page.getByRole('heading', { name: 'Nhóm E2E' })).toBeVisible();

  const composer = alice.page.getByLabel(t.chat.composerLabel);
  await composer.fill('Chào cả nhóm');
  await composer.press('Enter');
  for (const p of [bob, carol]) {
    const item = p.page.getByRole('link', { name: /Nhóm E2E/ });
    await expect(item).toBeVisible();
    await item.click();
    await expect(log(p).getByText('Chào cả nhóm')).toBeVisible();
  }
  await bob.page.getByLabel(t.chat.composerLabel).fill('Bob đây');
  await bob.page.getByLabel(t.chat.composerLabel).press('Enter');
  await expect(log(carol).getByText('Bob đây')).toBeVisible();
  await expect(log(alice).getByText('Bob đây')).toBeVisible();

  // Đổi tên (chỉ trưởng nhóm).
  await alice.page.getByRole('button', { name: t.chat.roomOptions, exact: true }).click();
  await alice.page.getByRole('menuitem', { name: t.groups.rename }).click();
  const rename = alice.page.getByRole('dialog', { name: t.groups.rename });
  await rename.getByLabel(t.groups.title).fill('Nhóm E2E mới');
  await rename.getByRole('button', { name: t.common.save }).click();
  await expect(alice.page.getByRole('heading', { name: 'Nhóm E2E mới' })).toBeVisible();

  // Thành viên thường chỉ xem danh sách.
  await bob.page.getByRole('button', { name: t.chat.roomOptions, exact: true }).click();
  await expect(bob.page.getByRole('menuitem', { name: t.groups.viewMembers })).toBeVisible();
  await expect(bob.page.getByRole('menuitem', { name: t.groups.rename })).toHaveCount(0);
  await bob.page.keyboard.press('Escape');

  // Trưởng nhóm xóa Carol → Carol thấy thông báo bị xóa khỏi nhóm.
  await alice.page.getByRole('button', { name: t.chat.roomOptions, exact: true }).click();
  await alice.page.getByRole('menuitem', { name: t.groups.manageMembers }).click();
  await alice.page.getByRole('button', { name: t.groups.memberActions(c.displayName) }).click();
  await alice.page.getByRole('menuitem', { name: t.groups.removeMember }).click();
  await alice.page.getByRole('button', { name: t.groups.remove, exact: true }).click();
  await expect(alice.page.getByRole('list', { name: t.groups.members(2) })).toBeVisible();
  // Server không phát event khi đổi tên nhóm → Carol vẫn giữ tên cũ tới khi tải lại.
  await expect(carol.page.getByRole('dialog', { name: t.chat.removedFromGroup('Nhóm E2E') })).toBeVisible();
});
