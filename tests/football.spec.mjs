import { test, expect } from '@playwright/test';
import { setup } from './helpers.mjs';

test('Ngoại hạng Anh, bóng đá Việt Nam và chọn nguồn đúng trận', async ({ page }, testInfo) => {
  await setup(page);
  await page.goto('/football');
  await expect(page.locator('.match-card')).toContainText('Manchester United');
  await expect(page.locator('.match-card')).toContainText('Chelsea');
  await expect(page.locator('.match-watch')).toContainText('1 nguồn xem');
  await page.locator('.match-watch').click();
  await page.getByRole('button',{name:'Kiểm tra nguồn trước giờ đấu'}).click();
  await expect(page.locator('iframe')).toHaveAttribute('src', 'https://embed.film.test/epl-hd');
  await page.getByRole('button', { name: 'PPV · SD' }).click();
  await page.getByRole('button',{name:'Kiểm tra nguồn trước giờ đấu'}).click();
  await expect(page.locator('iframe')).toHaveAttribute('src', 'https://embed.film.test/epl-sd');
  await expect(page.getByRole('region', { name: 'Chat cùng người xem' })).toBeVisible();
  await page.goto('/football?league=vleague');
  await expect(page.locator('.match-card')).toContainText('Công An Hà Nội');
  await page.locator('.match-watch').click();
  await page.getByRole('button',{name:'Kiểm tra nguồn trước giờ đấu'}).click();
  await expect(page.locator('iframe')).toHaveAttribute('src', 'https://embed.film.test/vleague');
  await page.goto('/football?tab=streams');
  await expect(page.locator('.football-stream-card')).toHaveCount(2);
  await expect(page.locator('.football-stream-grid')).not.toContainText('NFL');
  await page.locator('.football-stream-card').first().click();
  await expect(page.locator('iframe')).toHaveAttribute('src','https://embed.film.test/epl-hd');
  await page.goto('/football?tab=streams');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.screenshot({ path: `test-results/football-${testInfo.project.name}.png`, fullPage: true });
});

test('một nguồn thể thao lỗi không chặn các nguồn còn lại', async ({ page }) => {
  await setup(page);
  await page.route('https://rockyvideo.st/api/**', route => route.fulfill({ status: 503, body: '{}' }));
  await page.goto('/football?tab=streams');
  await expect(page.locator('.football-stream-card')).toHaveCount(2);
  await expect(page.getByText('Một số nhà cung cấp đang gián đoạn; các nguồn còn lại vẫn hiển thị.')).toBeVisible();
});

test('feed đến muộn không làm mất phòng chat đang xem', async ({ page }) => {
  const bus=new Set();
  await setup(page,{chatBus:bus});
  let release;
  const held=new Promise(resolve=>{release=resolve;});
  await page.route('https://rockyvideo.st/api/**',async route=>{await held;await route.fulfill({contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:'{"events":[]}'});});
  await page.goto('/football/watch/1001');
  await page.locator('.chat-panel').scrollIntoViewIfNeeded();
  await expect(page.locator('.chat-panel')).toHaveAttribute('data-connected','true');
  await page.getByRole('textbox',{name:'Tên trong phòng chat'}).fill('Giữ tên của tôi');
  await page.getByRole('button',{name:'PPV · SD'}).click();
  await page.getByRole('button',{name:'Kiểm tra nguồn trước giờ đấu'}).click();
  await expect(page.locator('iframe')).toHaveAttribute('src','https://embed.film.test/epl-sd');
  const connection=[...bus][0];
  const original=await page.locator('.chat-panel').elementHandle();
  const response=page.waitForResponse(response=>response.url().startsWith('https://rockyvideo.st/api/'));
  release();await response;
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  expect(await original.evaluate(element=>element.isConnected)).toBe(true);
  await expect(page.getByRole('textbox',{name:'Tên trong phòng chat'})).toHaveValue('Giữ tên của tôi');
  expect(bus.has(connection)).toBe(true);
  await expect(page.locator('iframe')).toHaveAttribute('src','https://embed.film.test/epl-sd');
});

test('nguồn từ chối nhúng chỉ mở tab riêng, iframe khác luôn sandbox', async ({page})=>{
  await setup(page);
  await page.route('https://api.ppv.st/**',route=>route.fulfill({contentType:'application/json',body:JSON.stringify({streams:[{category:'Football',streams:[{id:2,name:'Test match',iframe:'https://streamer.st/embed/test',source_tag:'HD',substreams:[{source_tag:'Nguồn khác',iframe:'https://embed.film.test/safe'}]}]}]})}));
  await page.route('https://streamer.st/**',route=>route.fulfill({contentType:'text/html',body:'<html><body>Public player fixture</body></html>'}));
  let remoteRequests=0;page.on('request',request=>{if(new URL(request.url()).host==='streamer.st')remoteRequests++;});
  await page.goto('/football/live/ppv/2');
  const external=page.getByRole('link',{name:'Mở player ở tab mới'});
  const inWeb=page.getByRole('button',{name:'Phát trong web'});
  await expect(inWeb).toBeVisible();
  await expect(external).toBeVisible();
  await expect(external).toBeInViewport({ratio:1});
  await expect(external).toHaveAttribute('href','https://streamer.st/embed/test');
  await expect(external).toHaveAttribute('target','_blank');
  await expect(external).toHaveAttribute('rel','noopener noreferrer');
  await expect(page.locator('.mascot')).toBeHidden();
  await expect(page.locator('iframe')).toHaveCount(0); expect(remoteRequests).toBe(0);
  await inWeb.click();
  await expect(page.locator('iframe')).toHaveAttribute('src','https://streamer.st/embed/test');
  expect(await page.locator('iframe').getAttribute('sandbox')).toBeNull();
  await page.getByRole('button',{name:'PPV · Nguồn khác'}).click();
  await expect(page.locator('iframe')).toHaveAttribute('sandbox','allow-scripts allow-same-origin allow-presentation');
  await expect(page.locator('iframe')).toHaveAttribute('src','https://embed.film.test/safe');
  await page.getByRole('button',{name:'PPV · HD',exact:true}).click();
  await expect(external).toBeVisible();
  await expect(page.locator('iframe')).toHaveCount(0); expect(remoteRequests).toBeGreaterThan(0);
});
