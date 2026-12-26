import { test, expect } from '@playwright/test';
import { setup, movies } from './helpers.mjs';

async function openPlayer(page) {
  await setup(page);
  await page.goto('/watch/phimapi/cau-chuyen-1');
  await expect.poll(()=>page.locator('video').evaluate(v=>v.readyState)).toBeGreaterThanOrEqual(2);
  await page.locator('video').evaluate(v=>{v.pause();v.currentTime=12;});
  await page.evaluate(()=>document.activeElement?.blur());
}

test('phím tắt player hoạt động và bỏ qua chat, search, select',async({page})=>{
  await openPlayer(page);
  const video=page.locator('video');
  await page.keyboard.press('j');
  expect(await video.evaluate(v=>v.currentTime)).toBeCloseTo(2,0);
  await page.keyboard.press('l');
  expect(await video.evaluate(v=>v.currentTime)).toBeCloseTo(12,0);
  await page.keyboard.press('ArrowRight');
  expect(await video.evaluate(v=>v.currentTime)).toBeCloseTo(17,0);
  await page.keyboard.press('ArrowLeft');
  expect(await video.evaluate(v=>v.currentTime)).toBeCloseTo(12,0);
  await page.keyboard.press('k');await expect.poll(()=>video.evaluate(v=>v.paused)).toBe(false);
  await page.keyboard.press('k');await expect.poll(()=>video.evaluate(v=>v.paused)).toBe(true);
  await video.evaluate(v=>{v.muted=false;});
  await page.keyboard.press('m');expect(await video.evaluate(v=>v.muted)).toBe(true);
  await page.getByRole('textbox',{name:'Nhập tin nhắn'}).fill('jkml');
  await page.keyboard.press('k');await page.keyboard.press('m');
  expect(await video.evaluate(v=>v.paused)).toBe(true);
  expect(await video.evaluate(v=>v.muted)).toBe(true);
  await page.getByRole('textbox',{name:'Tìm phim',exact:true}).fill('jklm');
  await page.keyboard.press('Space');expect(await video.evaluate(v=>v.paused)).toBe(true);
  await page.getByRole('combobox',{name:'Tốc độ phát'}).focus();
  await page.keyboard.press('k');expect(await video.evaluate(v=>v.paused)).toBe(true);
  await page.locator('.watch-episodes').getByRole('link',{name:'Tập 2',exact:true}).click();
  await expect.poll(()=>video.evaluate(v=>v.readyState)).toBeGreaterThanOrEqual(2);
  await video.evaluate(v=>v.pause());await page.evaluate(()=>document.activeElement?.blur());
  await page.keyboard.press('k');await expect.poll(()=>video.evaluate(v=>v.paused)).toBe(false);
});

test('nhớ tốc độ và âm lượng qua đổi tập và reload',async({page})=>{
  await openPlayer(page);
  const video=page.locator('video');
  await page.getByRole('combobox',{name:'Tốc độ phát'}).selectOption('1.5');
  await video.evaluate(v=>{v.volume=0.35;v.muted=true;});
  await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('filmrathay.player.v1'))?.rate)).toBe(1.5);
  await page.locator('.watch-episodes').getByRole('link',{name:'Tập 2',exact:true}).click();
  await expect.poll(()=>video.evaluate(v=>v.readyState)).toBeGreaterThanOrEqual(2);
  expect(await video.evaluate(v=>v.playbackRate)).toBe(1.5);
  expect(await video.evaluate(v=>v.volume)).toBeCloseTo(0.35);
  await page.reload();
  await expect(page.getByRole('combobox',{name:'Tốc độ phát'})).toHaveValue('1.5');
  expect(await video.evaluate(v=>v.volume)).toBeCloseTo(0.35);
});

test('hết tập đếm ngược 5 giây rồi chuyển đúng tập',async({page},testInfo)=>{
  await openPlayer(page);
  await page.clock.install();
  await page.locator('video').dispatchEvent('ended');
  await expect(page.locator('#next-up')).toBeVisible();
  await expect(page.locator('#next-up-seconds')).toHaveText('5');
  await page.screenshot({path:`test-results/player-upgrade-${testInfo.project.name}.png`,fullPage:true});
  await page.clock.runFor(4000);
  await expect(page.locator('#next-up-seconds')).toHaveText('1');
  await expect(page).not.toHaveURL(/episode=1/);
  await page.clock.runFor(1000);
  await expect(page).toHaveURL(/episode=1/);
  await expect(page.locator('.watch-episodes .active')).toHaveText('Tập 2');
});

test('HLS khôi phục tốc độ đã chọn sau reload',async({page})=>{
  await setup(page,{playback:'hls'});
  await page.goto('/watch/phimapi/cau-chuyen-1');
  await expect.poll(()=>page.locator('video').evaluate(v=>v.readyState)).toBeGreaterThanOrEqual(2);
  await page.getByRole('combobox',{name:'Tốc độ phát'}).selectOption('1.5');
  await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('filmrathay.player.v1'))?.rate)).toBe(1.5);
  await page.reload();
  await expect.poll(()=>page.locator('video').evaluate(v=>v.readyState)).toBeGreaterThanOrEqual(2);
  expect(await page.locator('video').evaluate(v=>v.playbackRate)).toBe(1.5);
  await expect(page.getByRole('combobox',{name:'Tốc độ phát'})).toHaveValue('1.5');
});

test('có thể hủy hoặc tắt tự chuyển tập, tập cuối không tạo đếm ngược',async({page})=>{
  await openPlayer(page);await page.clock.install();
  await page.locator('video').dispatchEvent('ended');
  await page.getByRole('button',{name:'Hủy chuyển tập'}).click();
  await page.clock.runFor(6000);await expect(page).not.toHaveURL(/episode=1/);
  await expect(page.locator('#next-up')).toBeHidden();
  await page.getByRole('switch',{name:'Tự chuyển tập',exact:true}).uncheck();
  await page.locator('video').dispatchEvent('ended');
  await expect(page.locator('#next-up')).toBeHidden();
  await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('filmrathay.settings.v1'))?.auto_next)).toBe(false);
  await page.locator('.watch-episodes').getByRole('link',{name:'Tập 2',exact:true}).click();
  await page.getByRole('switch',{name:'Tự chuyển tập',exact:true}).check();
  await page.locator('video').dispatchEvent('ended');
  await expect(page.locator('#next-up')).toBeHidden();
});

test('thử lại nguồn lỗi tải lại đúng video khi nguồn hoạt động trở lại',async({page})=>{
  await setup(page);
  let healthy=false;
  await page.route('https://phimapi.com/phim/**',route=>route.fulfill({contentType:'application/json',body:JSON.stringify({movie:movies[0],episodes:[{server_name:'Vietsub',server_data:[{name:'1',link_m3u8:'https://media.film.test/sample.mp4'}]}]})}));
  await page.route('https://media.film.test/sample.mp4',route=>healthy?route.fallback():route.abort());
  await page.goto('/watch/phimapi/cau-chuyen-1');
  await expect(page.getByRole('button',{name:'Thử lại video'})).toBeVisible();
  healthy=true;await page.getByRole('button',{name:'Thử lại video'}).click();
  await expect.poll(()=>page.locator('video').evaluate(v=>v.readyState)).toBeGreaterThanOrEqual(2);
  await expect(page.getByRole('button',{name:'Thử lại video'})).toBeHidden();
});

test('rời trang xem hủy đếm ngược và listener player',async({page})=>{
  await openPlayer(page);await page.clock.install();
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.locator('video').dispatchEvent('ended');
  await expect(page.locator('#next-up')).toBeVisible();
  await page.getByRole('link',{name:'FilmRatHay — Trang chủ'}).first().click();
  await expect(page).toHaveURL('/');
  await page.clock.runFor(6000);
  await expect(page).toHaveURL('/');
  await expect(page.locator('video')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('đổi server giữ đúng tập và vị trí đang xem',async({page})=>{
  await setup(page);
  const episode=name=>({name,link_m3u8:'https://media.film.test/sample.mp4'});
  await page.route('https://phimapi.com/phim/**',route=>route.fulfill({contentType:'application/json',body:JSON.stringify({movie:movies[0],episodes:[{server_name:'Vietsub',server_data:['1','2','3'].map(episode)},{server_name:'Lồng tiếng',server_data:['2','3'].map(episode)}]})}));
  await page.goto('/watch/phimapi/cau-chuyen-1?server=0&episode=1');
  const video=page.locator('video');
  await expect.poll(()=>video.evaluate(v=>v.readyState)).toBeGreaterThanOrEqual(2);
  await video.evaluate(v=>{v.pause();v.currentTime=12;});
  await page.getByRole('combobox',{name:'Chọn server'}).selectOption('1');
  await expect(page).toHaveURL(/server=1&episode=0/);
  await expect(page.locator('.watch-episodes .active')).toHaveText('Tập 2');
  await expect.poll(()=>video.evaluate(v=>v.readyState)).toBeGreaterThanOrEqual(2);
  await expect.poll(()=>video.evaluate(v=>v.currentTime)).toBeGreaterThanOrEqual(11.5);
});

async function openVariants(page){
  await setup(page,{playback:'hls'});
  const requested=[];page.on('request',request=>{const height=request.url().match(/film\.test\/(\d+)\/.*\.ts$/)?.[1];if(height)requested.push(height);});
  await page.route('https://phimapi.com/phim/**',route=>route.fulfill({contentType:'application/json',body:JSON.stringify({movie:movies[0],episodes:[{server_name:'Vietsub',server_data:[{name:'1',link_m3u8:'https://media.film.test/master.m3u8'}]}]})}));
  await page.route('https://media.film.test/master.m3u8',route=>route.fulfill({contentType:'application/vnd.apple.mpegurl',headers:{'access-control-allow-origin':'*'},body:'#EXTM3U\n'+[[1280,720,3e6],[3840,2160,2e7],[1920,1080,6e6]].map(([w,h,b])=>`#EXT-X-STREAM-INF:BANDWIDTH=${b},RESOLUTION=${w}x${h},CODECS="avc1.64000a,mp4a.40.2"\n${h}/stream.m3u8\n`).join('')}));
  await page.goto('/watch/phimapi/cau-chuyen-1');
  const video=page.locator('video');
  await expect.poll(()=>video.evaluate(v=>v.readyState),{timeout:20000}).toBeGreaterThanOrEqual(2);
  await video.evaluate(async v=>{v.muted=true;await v.play();});
  // Shaka tự tua tới khung đầu tiên; player bỏ qua các lần chờ trong 2 giây sau khi tua.
  await expect.poll(()=>video.evaluate(v=>v.currentTime)).toBeGreaterThan(2.6);
  return {requested,stall:()=>video.evaluate(v=>{for(let i=0;i<3;i++)v.dispatchEvent(new Event('waiting'));})};
}

test('đứng hình nhiều lần thì chuyển từ cao nhất sang tự động',async({page})=>{
  const {requested,stall}=await openVariants(page);
  const quality=page.locator('#quality-select');await expect(quality).toHaveValue('max');
  await stall();await expect(quality).toHaveValue('auto');
  await expect(page.locator('#player-status')).not.toHaveAttribute('data-error','true');
  expect(requested[0]).toBe('2160');
});

test('chất lượng người xem tự chọn không bị hạ khi đứng hình',async({page})=>{
  const {stall}=await openVariants(page);
  const quality=page.locator('#quality-select');
  await quality.selectOption('1080');await stall();await expect(quality).toHaveValue('1080');
  await quality.selectOption('max');await stall();await expect(quality).toHaveValue('max');
});
