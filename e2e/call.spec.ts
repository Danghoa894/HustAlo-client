// e2e/call.spec.ts @media — gọi thoại/video 1-1 qua WebRTC thật (thiết bị giả của Chromium), báo hiệu qua Socket.IO
// của hustalo-server: call:invite → call:accept → call:offer/answer/ice → media chảy → call:end; từ chối; lịch sử.
import { expect, test } from '@playwright/test';
import { vi as t } from '../src/i18n/vi';
import { expectMediaFlowing, twoUsers, type Party } from './fixtures';

const parties: Party[] = [];
test.afterEach(async ({ browser: _browser }, info) => {
  if (info.status !== info.expectedStatus) {
    for (const p of parties) await info.attach(`call-events-${p.user.displayName}`, { body: p.callEvents.join('\n') });
  }
  await Promise.all(parties.splice(0).map((p) => p.ctx.close()));
});

test('gọi thoại: đổ chuông → trả lời → âm thanh hai chiều → kết thúc; gọi video bị từ chối; lịch sử @media', async ({
  browser,
  request,
}) => {
  const { alice, bob, conversationId } = await twoUsers(browser, request);
  parties.push(alice, bob);
  const a = alice.user;
  const b = bob.user;

  await alice.page.getByRole('button', { name: t.calls.callVoice(b.displayName) }).click();
  await expect(alice.page.getByText(t.calls.ringing)).toBeVisible();
  const incoming = bob.page.getByRole('alertdialog');
  await expect(incoming).toContainText(a.displayName);
  await expect(incoming).toContainText(t.calls.incomingVoice);
  await bob.page.getByRole('button', { name: t.calls.acceptLabel(a.displayName) }).click();

  await expect(alice.page).toHaveURL(/\/call\/[a-f0-9]{24}$/);
  await expect(bob.page).toHaveURL(/\/call\/[a-f0-9]{24}$/);
  await expect(alice.page.getByText(t.calls.connecting)).toBeHidden({ timeout: 20_000 });
  await expectMediaFlowing(alice.page, 'audio');
  await expectMediaFlowing(bob.page, 'audio');

  await alice.page.getByRole('button', { name: t.calls.hangup }).click();
  await expect(alice.page.getByText(t.calls.ended.HANGUP)).toBeVisible();
  await expect(bob.page.getByText(t.calls.ended.HANGUP)).toBeVisible();
  await expect(bob.page.getByRole('button', { name: t.calls.hangup })).toBeHidden({ timeout: 10_000 });
  await expect(bob.page).toHaveURL(new RegExp(`/chats/${conversationId}$`)); // quay lại phòng chat

  // Video: Bob từ chối.
  await expect(alice.page.getByRole('button', { name: t.calls.callVideo(b.displayName) })).toBeVisible({
    timeout: 10_000,
  });
  await alice.page.getByRole('button', { name: t.calls.callVideo(b.displayName) }).click();
  await expect(bob.page.getByRole('alertdialog')).toContainText(t.calls.incomingVideo);
  await bob.page.getByRole('button', { name: t.calls.rejectLabel(a.displayName) }).click();
  await expect(alice.page.getByText(t.calls.ended.REJECTED)).toBeVisible();

  // Lịch sử (GET /calls): 1 cuộc gọi thoại có thời lượng + 1 cuộc gọi video bị từ chối.
  await bob.page.goto('/chats');
  await bob.page.getByRole('tab', { name: t.calls.tabCalls }).click();
  await expect(bob.page.getByText(t.calls.outcome.REJECTED)).toBeVisible();
  await expect(bob.page.getByRole('button', { name: t.calls.callBack(a.displayName) })).toHaveCount(2);
});

test('gọi video: hình ảnh hai chiều, tắt micro, người nhận cúp máy @media', async ({ browser, request }) => {
  const { alice, bob } = await twoUsers(browser, request);
  parties.push(alice, bob);
  await alice.page.getByRole('button', { name: t.calls.callVideo(bob.user.displayName) }).click();
  await bob.page.getByRole('button', { name: t.calls.acceptLabel(alice.user.displayName) }).click();
  await expectMediaFlowing(alice.page, 'video', 20_000);
  await expectMediaFlowing(bob.page, 'video', 20_000);
  await expect(alice.page.locator('video').first()).toBeVisible();

  await alice.page.getByRole('button', { name: t.calls.micOff }).click();
  await expect(alice.page.getByRole('button', { name: t.calls.micOn })).toBeVisible();

  await bob.page.getByRole('button', { name: t.calls.hangup }).click();
  await expect(alice.page.getByText(t.calls.ended.HANGUP)).toBeVisible();
});
