import { test, expect } from '@playwright/test';
import { setup } from './helpers.mjs';

test('hai người nhận chat, emoji nhỏ và tự bỏ tin cũ khi khung đầy', async ({ page, browser }, testInfo) => {
  const bus = new Set();
  await setup(page, { chatBus: bus });
  const other = await browser.newContext({ baseURL: testInfo.project.use.baseURL });
  const peer = await other.newPage();
  try {
    await setup(peer, { chatBus: bus });
    await page.goto('/watch/phimapi/cau-chuyen-1');
    await peer.goto('/watch/phimapi/cau-chuyen-1');
    await page.locator('.chat-panel').scrollIntoViewIfNeeded();
    await expect(page.locator('.chat-panel')).toHaveAttribute('data-connected', 'true');
    await peer.locator('.chat-panel').scrollIntoViewIfNeeded();
    await expect(peer.locator('.chat-panel')).toHaveAttribute('data-connected', 'true');
    await page.getByRole('textbox', { name: 'Tên trong phòng chat' }).fill('An');
    await page.getByRole('textbox', { name: 'Nhập tin nhắn' }).fill('Phim hay quá ');
    await page.getByRole('button', { name: 'Chọn emoji' }).click();
    await page.getByRole('button', { name: 'Chèn 🍿' }).click();
    await page.getByRole('button', { name: 'Gửi tin nhắn' }).click();
    await expect(peer.locator('.chat-message')).toContainText('Phim hay quá 🍿');
    await expect(peer.locator('.chat-message strong')).toHaveText('An');
    expect(await page.locator('.chat-emoji-toggle').evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeLessThanOrEqual(16);
    // Gửi tới mọi người trong phòng: thứ tự kết nối của hai trang không cố định.
    for (let index=0; index<30; index++) for (const socket of bus) socket.send(JSON.stringify({ v: 1, id: `test-${index}`, client: 'other-test-client', name: 'Bạn xem cùng', text: `Tin mới ${index}`, at: Date.now() }));
    await expect(page.locator('.chat-messages')).toContainText('Tin mới 29');
    await expect(page.locator('.chat-messages')).not.toContainText('Tin mới 0');
    const bounds = await page.locator('.chat-messages').evaluate(element => ({ children: element.children.length, scroll: element.scrollHeight, height: element.clientHeight }));
    expect(bounds.children).toBeLessThan(12);
    expect(bounds.scroll).toBeLessThanOrEqual(bounds.height + 1);
    await page.screenshot({ path: `test-results/chat-${testInfo.project.name}.png`, fullPage: true });
  } finally { await other.close(); }
});

test('tin nhắn được render thành text và không có lịch sử sau reload', async ({ page }) => {
  const bus = new Set();
  await setup(page, { chatBus: bus });
  await page.goto('/watch/phimapi/cau-chuyen-1');
  await page.locator('.chat-panel').scrollIntoViewIfNeeded();
  await expect(page.locator('.chat-panel')).toHaveAttribute('data-connected', 'true');
  const socket = [...bus][0];
  socket.send(JSON.stringify({ v: 1, id: 'xss-test', client: 'remote', name: '<b>An</b>', text: '<img src=x onerror=alert(1)>', at: Date.now() }));
  await expect(page.locator('.chat-message p')).toHaveText('<img src=x onerror=alert(1)>');
  await expect(page.locator('.chat-message img')).toHaveCount(0);
  await page.reload();
  await page.locator('.chat-panel').scrollIntoViewIfNeeded();
  await expect(page.locator('.chat-panel')).toHaveAttribute('data-connected', 'true');
  await expect(page.locator('.chat-message')).toHaveCount(0);
});
