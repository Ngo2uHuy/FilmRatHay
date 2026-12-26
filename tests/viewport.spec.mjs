import { test, expect } from '@playwright/test';
import { setup, movies } from './helpers.mjs';

test('360px giữ điều hướng, CTA, player và chat trong khung', async ({ page }) => {
  await page.setViewportSize({width:360,height:800});
  await setup(page);
  await page.route('https://phimapi.com/danh-sach/**',route=>route.fulfill({contentType:'application/json',body:JSON.stringify({items:[{...movies[0],name:'Những cuộc phiêu lưu bất tận qua các thế giới huyền bí và hành trình tìm lại ký ức của người anh hùng giữa thành phố không bao giờ ngủ'}],pagination:{currentPage:1,totalPages:1}})}));
  await page.goto('/');
  await expect(page.locator('.hero h1')).toContainText('Những cuộc phiêu lưu');
  await expect(page.locator('.hero-actions .button-primary')).toBeInViewport({ratio:1});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.goto('/watch/phimapi/cau-chuyen-1');
  await expect(page.locator('video')).toBeVisible();
  await page.locator('.chat-panel').scrollIntoViewIfNeeded();
  await expect(page.locator('.chat-panel')).toHaveAttribute('data-connected','true');
  await expect(page.locator('.mascot')).toBeHidden();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.goto('/football');
  await expect(page.locator('.match-card')).toBeVisible();
  await expect(page.locator('.mascot')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
