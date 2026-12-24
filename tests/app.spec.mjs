import { test, expect } from '@playwright/test';
import { setup, movies } from './helpers.mjs';

test('trang chủ responsive, ảnh lazy và không tải media player sớm', async ({ page }, testInfo) => {
  await setup(page);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const playerRequests = [];
  page.on('request', request => { if (/(shaka-player|mqtt\.min\.js|assets\/chat\.js)/.test(request.url())) playerRequests.push(request.url()); });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Những Ngày Rực Rỡ', exact: true })).toBeVisible();
  await expect(page.locator('.movie-card')).toHaveCount(12);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await expect(page.locator('.poster').first()).toHaveAttribute('loading', 'lazy');
  expect(playerRequests).toHaveLength(0);
  expect(await page.evaluate(() => document.querySelectorAll('audio,video,iframe').length)).toBe(0);
  await page.screenshot({ path: `test-results/home-${testInfo.project.name}.png`, fullPage: true });
  expect(errors).toEqual([]);
});

test('tìm kiếm, phân trang và trạng thái không có kết quả', async ({ page }) => {
  await setup(page);
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Tìm phim', exact: true }).fill('Conan & bạn');
  await page.getByRole('textbox', { name: 'Tìm phim', exact: true }).press('Enter');
  await expect(page).toHaveURL(/q=Conan/);
  await expect(page.getByRole('heading', { name: /Kết quả cho/ })).toContainText('Conan & bạn');
  await page.getByRole('link', { name: 'Trang sau' }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(page.locator('.results-label')).toContainText('Trang 2 / 3');
  await page.getByRole('textbox', { name: 'Tìm phim', exact: true }).fill('khong-co');
  await page.getByRole('textbox', { name: 'Tìm phim', exact: true }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Chưa tìm thấy câu chuyện này' })).toBeVisible();
});

test('chi tiết phim, lưu danh sách và giữ sau reload', async ({ page }) => {
  await setup(page);
  await page.goto('/movie/phimapi/cau-chuyen-1');
  await expect(page.getByRole('heading', { name: 'Những Ngày Rực Rỡ', exact: true })).toBeVisible();
  await expect(page.getByText('Đạo diễn mẫu', { exact: true })).toBeVisible();
  await expect(page.locator('.episode-grid .episode-button')).toHaveCount(2);
  await page.getByRole('button', { name: '+ Danh sách của tôi', exact: true }).click();
  await page.goto('/library');
  await expect(page.locator('.movie-card')).toHaveCount(1);
  await page.reload();
  await expect(page.locator('.movie-title')).toHaveText('Những Ngày Rực Rỡ');
  await page.getByRole('button', { name: 'Bỏ lưu phim' }).click();
  await expect(page.getByRole('heading', { name: 'Để dành những thước phim hay' })).toBeVisible();
});

test('tùy chỉnh, nguồn bổ sung và reduced motion', async ({ page }) => {
  await setup(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Mở tùy chỉnh' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('switch', { name: /Âm thanh tương tác/ })).not.toBeChecked();
  await expect(dialog.getByRole('switch', { name: /Nhạc nền ambient/ })).not.toBeChecked();
  await dialog.getByRole('switch', { name: /Hiệu ứng giao diện/ }).uncheck();
  await expect(page.locator('html')).toHaveAttribute('data-effects', 'false');
  await dialog.getByRole('switch', { name: /Raty, bạn đồng hành/ }).uncheck();
  await dialog.getByRole('combobox', { name: 'Nguồn API' }).selectOption('nguonc');
  await page.getByRole('button', { name: 'Đóng tùy chỉnh' }).click();
  await expect(page.locator('.movie-card')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Lời nhắn từ Raty' })).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.movie-card')).toHaveCount(1);
});

test('lỗi nguồn có thông báo và lối đổi nguồn', async ({ page }) => {
  await setup(page, { fail: true });
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('HTTP 503');
  await page.getByRole('link', { name: 'Chọn nguồn khác' }).click();
  await expect(page.getByRole('heading', { name: 'Góc xem phim của bạn' })).toBeVisible();
});

test('player, chuyển tập, iframe sandbox và không tràn mobile', async ({ page }, testInfo) => {
  await setup(page);
  await page.goto('/watch/phimapi/cau-chuyen-1');
  await expect(page.locator('video')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Chất lượng', exact: true })).toBeVisible();
  await expect(page.locator('.watch-episodes .episode-button')).toHaveCount(2);
  await page.getByRole('link', { name: 'Tập tiếp theo' }).click();
  await expect(page).toHaveURL(/episode=1/);
  await expect(page.locator('.watch-episodes .active')).toHaveText('Tập 2');
  await page.getByRole('button', { name: 'Player nhúng', exact: true }).click();
  await expect(page.locator('iframe')).toHaveAttribute('src', 'https://embed.film.test/2');
  await expect(page.locator('iframe')).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin allow-presentation');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.screenshot({ path: `test-results/watch-${testInfo.project.name}.png`, fullPage: true });
});

test('player trực tiếp lỗi tự chuyển sang player nhúng', async ({ page }) => {
  await setup(page);
  await page.route('https://phimapi.com/phim/cau-chuyen-1', async route => {
    const movie = { ...movies[0], type: 'series', time: '45 phút/tập', content: 'Fixture', director: [], actor: [], category: [], country: [] };
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ status: true, movie, episodes: [{ server_name: 'Vietsub', server_data: [{ name: '1', link_m3u8: 'https://media.film.test/broken.m3u8', link_embed: 'https://embed.film.test/1' }] }] }) });
  });
  await page.goto('/watch/phimapi/cau-chuyen-1');
  await expect(page.locator('video')).toBeVisible();
  await expect(page.locator('iframe')).toHaveAttribute('src', 'https://embed.film.test/1', { timeout: 15000 });
  await expect(page.locator('iframe')).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin allow-presentation');
});

test('cache danh mục tránh fetch lặp khi điều hướng trở lại', async ({ page }) => {
  await setup(page);
  let listRequests = 0;
  page.on('request', request => { if (request.url().includes('phimapi.com/danh-sach/phim-moi-cap-nhat')) listRequests++; });
  await page.goto('/');
  await expect(page.locator('.movie-card')).toHaveCount(12);
  await page.locator('.movie-title').first().click();
  await expect(page.getByRole('heading', { name: 'Một chút về câu chuyện' })).toBeVisible();
  await page.locator('.brand').first().click();
  await expect(page.locator('.movie-card')).toHaveCount(12);
  expect(listRequests).toBe(1);
});

test('đường dẫn không tồn tại có trang phục hồi', async ({ page }) => {
  await setup(page);
  await page.goto('/khong-ton-tai');
  await expect(page.getByRole('heading', { name: 'Lạc sang một câu chuyện khác rồi' })).toBeVisible();
});

test('nhạc nền chỉ bật theo lựa chọn và dừng khi xem phim hoặc ẩn tab', async ({ page }) => {
  await page.addInitScript(() => {
    window.__audio = { contexts: 0, starts: 0, stops: 0 };
    const Original = window.AudioContext;
    window.AudioContext = class extends Original {
      constructor(...args) { super(...args); window.__audio.contexts++; }
      createOscillator() {
        const oscillator = super.createOscillator();
        const start = oscillator.start.bind(oscillator), stop = oscillator.stop.bind(oscillator);
        oscillator.start = (...args) => { window.__audio.starts++; return start(...args); };
        oscillator.stop = (...args) => { window.__audio.stops++; return stop(...args); };
        return oscillator;
      }
    };
  });
  await setup(page);
  await page.goto('/');
  await expect(page.locator('.movie-card')).toHaveCount(12);
  expect(await page.evaluate(() => window.__audio.contexts)).toBe(0);
  await page.getByRole('button', { name: 'Mở tùy chỉnh' }).click();
  await page.getByRole('switch', { name: /Nhạc nền ambient/ }).check();
  await expect.poll(() => page.evaluate(() => window.__audio.starts)).toBe(2);
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  await expect.poll(() => page.evaluate(() => window.__audio.stops)).toBe(2);
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
  await expect.poll(() => page.evaluate(() => window.__audio.starts)).toBe(4);
  await page.getByRole('button', { name: 'Đóng tùy chỉnh' }).click();
  await page.getByRole('link', { name: 'Xem ngay', exact: true }).click();
  await expect(page.locator('video')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__audio.stops)).toBe(4);
});
