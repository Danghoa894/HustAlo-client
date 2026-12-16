// e2e/friends.spec.ts — kết bạn: gửi lời mời (POST /friendships/requests → friend:request), chấp nhận
// (PATCH /friendships/requests/:id/accept → friend:accepted), danh sách bạn bè, nhắn tin từ danh sách bạn bè.
import { expect, test } from '@playwright/test';
import { vi as t } from '../src/i18n/vi';
import { newUser, openParty, registerViaApi, type Party } from './fixtures';

const parties: Party[] = [];
test.afterEach(async () => {
  await Promise.all(parties.splice(0).map((p) => p.ctx.close()));
});

test('gửi lời mời → người nhận chấp nhận realtime → cả hai thấy nhau trong Bạn bè', async ({ browser, request }) => {
  const a = await registerViaApi(request, newUser('Alice'));
  const b = await registerViaApi(request, newUser('Bob'));
  const alice = await openParty(browser, a);
  const bob = await openParty(browser, b);
  parties.push(alice, bob);

  await alice.page.getByRole('button', { name: t.conversations.newChat }).click();
  const dialog = alice.page.getByRole('dialog', { name: t.conversations.newChat });
  await dialog.getByPlaceholder(t.groups.searchUsers).fill(b.username);
  await dialog.getByRole('button', { name: t.friends.addTo(b.displayName) }).click();
  await expect(alice.page.getByText(t.friends.requestSent)).toBeVisible();
  await expect(dialog.getByRole('button', { name: t.friends.cancelTo(b.displayName) })).toBeVisible();
  await alice.page.keyboard.press('Escape');

  await expect(bob.page.getByText(t.friends.incoming)).toBeVisible();
  await bob.page.getByRole('tab', { name: t.friends.tabWithCount(1) }).click();
  await bob.page.getByRole('button', { name: t.friends.acceptFrom(a.displayName) }).click();
  await expect(
    bob.page.getByRole('region', { name: t.friends.list }).getByText(a.displayName, { exact: true }),
  ).toBeVisible();

  await expect(alice.page.getByText(t.friends.acceptedByOther)).toBeVisible();
  await alice.page.getByRole('tab', { name: t.friends.tab }).click();
  await alice.page.getByRole('button', { name: t.conversations.messageTo(b.displayName) }).click();
  await expect(alice.page).toHaveURL(/\/chats\/[a-f0-9]{24}$/);
  await expect(alice.page.getByRole('heading', { name: b.displayName })).toBeVisible();
});
