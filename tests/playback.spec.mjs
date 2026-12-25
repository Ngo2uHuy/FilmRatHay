import { test, expect } from '@playwright/test';
import { setup, movies } from './helpers.mjs';
import { readFileSync } from 'node:fs';

test('đổi tập khi HLS cũ đang tải không để phản hồi đến muộn làm treo tập mới',async({page})=>{
  await setup(page);
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  let release;const held=new Promise(resolve=>release=resolve);
  await page.route('https://phimapi.com/phim/**',route=>route.fulfill({contentType:'application/json',body:JSON.stringify({movie:movies[0],episodes:[{server_name:'Vietsub',server_data:[1,2,3].map(n=>({name:String(n),link_m3u8:`https://media.film.test/ep${n}/stream.m3u8`}))}]})}));
  await page.route('https://media.film.test/ep2/stream.m3u8',async route=>{
    await held;
    await route.fulfill({contentType:'application/vnd.apple.mpegurl',headers:{'access-control-allow-origin':'*'},body:readFileSync(new URL('./fixtures/playback/stream.m3u8',import.meta.url))}).catch(error=>{if(!/closed|handled|canceled|cancelled/i.test(error.message))throw error;});
  });
  try{
    await page.goto('/watch/phimapi/cau-chuyen-1');
    const video=page.locator('video');
    await expect.poll(()=>video.evaluate(v=>v.readyState),{timeout:15000}).toBeGreaterThanOrEqual(2);
    const slow=page.waitForRequest('https://media.film.test/ep2/stream.m3u8');
    await page.locator('.watch-episodes').getByRole('link',{name:'Tập 2',exact:true}).click();await slow;
    await page.locator('.watch-episodes').getByRole('link',{name:'Tập 3',exact:true}).click();release();
    await expect(page.locator('.watch-episodes .active')).toHaveText('Tập 3');
    await expect.poll(()=>video.evaluate(v=>v.readyState),{timeout:15000}).toBeGreaterThanOrEqual(2);
    await video.evaluate(async v=>{v.muted=true;await v.play();});
    await expect.poll(()=>video.evaluate(v=>v.currentTime)).toBeGreaterThan(0.3);
    await expect(page.locator('#player-status')).not.toHaveAttribute('data-error','true');
    expect(errors).toEqual([]);
  }finally{release();}
});

test('đổi tập HLS nhiều lần vẫn phát và không ghi tiến độ sang tập mới',async({page})=>{
  await setup(page,{playback:'hls'});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route('https://phimapi.com/phim/**',route=>route.fulfill({contentType:'application/json',body:JSON.stringify({movie:movies[0],episodes:[{server_name:'Vietsub',server_data:[1,2,3].map(n=>({name:String(n),link_m3u8:`https://media.film.test/ep${n}/stream.m3u8`}))}]})}));
  await page.goto('/watch/phimapi/cau-chuyen-1');
  const video=page.locator('video');
  await expect.poll(()=>video.evaluate(v=>v.readyState),{timeout:15000}).toBeGreaterThanOrEqual(2);
  await video.evaluate(async v=>{v.muted=true;await v.play();v.currentTime=2;});
  await expect.poll(()=>video.evaluate(v=>v.currentTime)).toBeGreaterThan(1.8);
  await video.evaluate(v=>v.pause());
  await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('filmrathay.library.v1')).history[0].episode)).toBe(0);
  for(const n of [2,3,1]){
    const request=page.waitForRequest(`https://media.film.test/ep${n}/stream.m3u8`);
    await page.locator('.watch-episodes').getByRole('link',{name:`Tập ${n}`,exact:true}).click();
    await request;
    await expect.poll(()=>video.evaluate(v=>v.readyState),{timeout:15000}).toBeGreaterThanOrEqual(2);
    await video.evaluate(async v=>{v.muted=true;await v.play();});
    await expect.poll(()=>video.evaluate(v=>v.paused)).toBe(false);
    await expect.poll(()=>video.evaluate(v=>v.currentTime)).toBeGreaterThan(0.15);
    expect(await video.evaluate(v=>v.currentTime)).toBeLessThan(1.8);
    await video.evaluate(v=>v.pause());
    const progress=await page.evaluate(()=>JSON.parse(localStorage.getItem('filmrathay.library.v1')).history[0]);
    expect(progress.episode).toBe(n-1);
    expect(progress.episode_name).toBe(String(n));
    expect(progress.position).toBeLessThan(1.8);
  }
  expect(errors).toEqual([]);
});

test('MP4 có audio phát được, lưu và khôi phục tiến độ, mở SRT cục bộ', async ({ page }) => {
  await setup(page);
  await page.goto('/watch/phimapi/cau-chuyen-1');
  const video = page.locator('video');
  await expect.poll(() => video.evaluate(video => Number.isFinite(video.duration) ? video.duration : 0)).toBeGreaterThan(25);
  await video.evaluate(async video => { video.muted = true; await video.play(); video.currentTime = 12; });
  await expect.poll(() => video.evaluate(video => video.currentTime)).toBeGreaterThan(11);
  await video.evaluate(video => video.pause());
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('filmrathay.library.v1'))?.history?.[0]?.position ?? 0)).toBeGreaterThan(11);
  const chooserEvent = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: '+ Mở tệp phụ đề' }).click();
  const chooser = await chooserEvent;
  await chooser.setFiles({ name: 'tieng-viet.srt', mimeType: 'application/x-subrip', buffer: Buffer.from('1\n00:00:10,000 --> 00:00:15,000\nXin chào, điện ảnh!\n') });
  await expect.poll(() => video.evaluate(video => Array.from(video.textTracks).some(track => track.cues?.[0]?.text === 'Xin chào, điện ảnh!'))).toBe(true);
  await page.goto('/library');
  await page.getByRole('button', { name: /Lịch sử xem/ }).click();
  await expect(page.locator('.history-item')).toHaveCount(1);
  await page.getByRole('link', { name: 'Tiếp tục xem', exact: true }).click();
  await expect.poll(() => page.locator('video').evaluate(video => video.currentTime)).toBeGreaterThan(11);
});

test('HLS tải Shaka theo nhu cầu và phát mẫu video/audio tự tạo', async ({ page }) => {
  // Exercise the MSE path even on Chromium versions with native HLS support.
  await page.addInitScript(() => {
    const original = HTMLMediaElement.prototype.canPlayType;
    HTMLMediaElement.prototype.canPlayType = function(type) { return type === 'application/vnd.apple.mpegurl' ? '' : original.call(this, type); };
  });
  await setup(page, { playback: 'hls' });
  const playerRequests = [];
  page.on('request', request => { if (request.url().includes('shaka-player')) playerRequests.push(request.url()); });
  await page.goto('/watch/phimapi/cau-chuyen-1');
  const video = page.locator('video');
  await expect.poll(() => video.evaluate(video => video.readyState), { timeout: 20000 }).toBeGreaterThanOrEqual(2);
  expect(playerRequests).toHaveLength(1);
  await video.evaluate(async video => { video.muted = true; await video.play(); });
  await expect.poll(() => video.evaluate(video => video.currentTime)).toBeGreaterThan(0.2);
  await expect(page.locator('#quality-select option')).not.toHaveCount(0);
  await expect(page.locator('#player-status')).not.toHaveAttribute('data-error', 'true');
});

for (const [name, file] of [['MPEG-DASH', 'manifest.mpd'], ['WebM', 'sample.webm']]) {
  test(`${name} phát được bằng media fixture tự tạo`, async ({ page }) => {
    await setup(page);
    await page.route('https://phimapi.com/phim/**', async route => {
      const { movies } = await import('./helpers.mjs');
      const movie = movies[0];
      return route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ movie, episodes: [{ server_name: 'Test', server_data: [{ name: '1', link_m3u8: `https://media.film.test/${file}` }] }] }) });
    });
    await page.goto('/watch/phimapi/cau-chuyen-1');
    const video = page.locator('video');
    await expect.poll(() => video.evaluate(video => video.readyState), { timeout: 20000 }).toBeGreaterThanOrEqual(2);
    await video.evaluate(async video => { video.muted = true; await video.play(); });
    await expect.poll(() => video.evaluate(video => video.currentTime)).toBeGreaterThan(0.15);
  });
}

test('HLS nhiều độ phân giải mặc định phát bản cao nhất và cho đổi tay', async ({ page }) => {
  await setup(page, { playback: 'hls' });
  const variants = [[1280, 720, 3e6], [3840, 2160, 2e7], [2560, 1440, 1e7], [1920, 1080, 6e6]];
  const requested = [];
  await page.route('https://phimapi.com/phim/**', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ movie: movies[0], episodes: [{ server_name: 'Vietsub', server_data: [{ name: '1', link_m3u8: 'https://media.film.test/master.m3u8' }] }] }) }));
  await page.route('https://media.film.test/master.m3u8', route => route.fulfill({ contentType: 'application/vnd.apple.mpegurl', headers: { 'access-control-allow-origin': '*' }, body: '#EXTM3U\n' + variants.map(([w, h, b]) => `#EXT-X-STREAM-INF:BANDWIDTH=${b},RESOLUTION=${w}x${h},CODECS="avc1.64000a,mp4a.40.2"\n${h}/stream.m3u8\n`).join('') }));
  page.on('request', request => { const height = request.url().match(/film\.test\/(\d+)\/.*\.ts$/)?.[1]; if (height) requested.push(height); });
  await page.goto('/watch/phimapi/cau-chuyen-1');
  const video = page.locator('video');
  await expect.poll(() => video.evaluate(v => v.readyState), { timeout: 20000 }).toBeGreaterThanOrEqual(2);
  const quality = page.locator('#quality-select');
  await expect(quality).toHaveValue('max');
  await expect(quality.locator('option')).toHaveText(['Cao nhất (4K)', 'Tự động theo mạng', '4K', '2K', '1080p', '720p']);
  expect([...new Set(requested)]).toEqual(['2160']);
  await quality.selectOption('720');
  await expect.poll(() => requested.includes('720')).toBe(true);
  await expect(page.locator('#player-status')).not.toHaveAttribute('data-error', 'true');
});

test('mục 4K liệt kê phim giấy phép mở và mở đúng nguồn phát', async ({ page }) => {
  await setup(page);
  let source;
  await page.route('https://storage.googleapis.com/shaka-demo-assets/**', route => { source = route.request().url(); return route.abort(); });
  await page.goto('/explore?type=4k');
  await expect(page.locator('.main-nav .active')).toHaveText('4K');
  await expect(page.locator('.movie-title')).toHaveText(['Sintel', 'Big Buck Bunny']);
  await page.goto('/movie/open/sintel');
  await expect(page.locator('.overview')).toContainText('CC BY 3.0');
  await page.getByRole('link', { name: 'Bắt đầu xem' }).click();
  await expect.poll(() => source).toContain('/sintel/dash.mpd');
});
