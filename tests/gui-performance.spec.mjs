import { test, expect } from '@playwright/test';
import {readFileSync} from 'node:fs';
import {setup,movies} from './helpers.mjs';

async function trailerPage(page,url='https://www.youtube.com/watch?v=abcDEF12345'){
  await setup(page);
  await page.route('https://phimapi.com/phim/**',route=>route.fulfill({contentType:'application/json',body:JSON.stringify({movie:{...movies[0],trailer_url:url,actor:[]},episodes:[]})}));
}

test('trailer mở popup theo click, đóng bằng nút/Escape thì dừng iframe và trả focus',async({page},info)=>{
  await trailerPage(page);
  let requests=0;
  await page.route('https://www.youtube-nocookie.com/**',route=>{requests++;return route.fulfill({contentType:'text/html',body:'<p>Trailer player fixture</p>'});});
  await page.goto('/movie/phimapi/cau-chuyen-1');
  const button=page.getByRole('button',{name:'Xem trailer',exact:true});
  await expect(button).toBeVisible();expect(requests).toBe(0);
  await button.click();const dialog=page.getByRole('dialog',{name:'Trailer phim'});
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('iframe')).toHaveAttribute('src','https://www.youtube-nocookie.com/embed/abcDEF12345?autoplay=1&playsinline=1&rel=0');
  await page.screenshot({path:`test-results/trailer-${info.project.name}.png`});
  await dialog.getByRole('button',{name:'Đóng trailer'}).click();
  await expect(dialog).toBeHidden();await expect(page.locator('.trailer-frame')).toHaveCount(0);await expect(button).toBeFocused();
  await button.click();await expect(dialog).toBeVisible();await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();await expect(page.locator('.trailer-frame')).toHaveCount(0);
});

test('trailer từ host chưa hỗ trợ chỉ hiện link nguồn trong popup',async({page})=>{
  await trailerPage(page,'https://trailers.example.test/trailer');
  await page.goto('/movie/phimapi/cau-chuyen-1');
  await page.getByRole('button',{name:'Xem trailer',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Trailer phim'});
  await expect(dialog.locator('iframe')).toHaveCount(0);
  await expect(dialog.getByRole('link',{name:'Mở trailer tại nguồn'})).toHaveAttribute('href','https://trailers.example.test/trailer');
});

test('GUI nav phản ánh loại phim và search giữ từ khóa trên URL',async({page},info)=>{
  await setup(page);await page.goto('/explore?type=single');
  await expect(page.locator('.main-nav .active')).toHaveText('Phim lẻ');
  await expect(page.locator('.mobile-nav .active')).toHaveText('Phim lẻ');
  await page.goto('/search?q=proxies%202026');
  await expect(page.getByRole('textbox',{name:'Tìm phim',exact:true})).toHaveValue('proxies 2026');
  await page.goto('/');await expect(page.locator('.movie-card')).toHaveCount(12);
  await expect(page.locator('.ad-slot')).toBeHidden();
  await expect(page.locator('.hero-actions .button-primary')).toBeInViewport({ratio:1});
  await page.screenshot({path:`test-results/gui-${info.project.name}.png`,fullPage:true});
});

test('ads chỉ tải gần viewport và dùng một observer qua DOM updates',async({page})=>{
  await page.setViewportSize({width:page.viewportSize().width,height:240});
  await page.addInitScript(()=>{window.__observerCount=0;const Native=window.IntersectionObserver;window.IntersectionObserver=class extends Native{constructor(...args){super(...args);window.__observerCount++;}};});
  await setup(page);
  await page.route('**/ads-config.js',route=>route.fulfill({contentType:'application/javascript',body:'window.FilmRatHayAds={enabled:true,client:"ca-pub-1111111111111111",slots:{"home-top":"1234567890"}};'}));
  let loads=0;
  await page.route('https://pagead2.googlesyndication.com/**',route=>{loads++;return route.fulfill({contentType:'application/javascript',body:'window.adsbygoogle=[];'});});
  await page.goto('/');await expect(page.locator('.ad-slot')).toHaveAttribute('data-ad-active','true');
  expect(loads).toBe(0);
  await page.locator('.ad-slot').scrollIntoViewIfNeeded();await expect.poll(()=>loads).toBe(1);
  await page.evaluate(()=>{for(let i=0;i<50;i++){const div=document.createElement('div');document.body.append(div);div.remove();}});
  expect(await page.evaluate(()=>window.__observerCount)).toBe(1);
});

test('ảnh cast đợi viewport, tối đa 3 request và giữ placeholder khi không có ảnh',async({page})=>{
  await page.setViewportSize({width:page.viewportSize().width,height:260});await setup(page);
  await page.route('https://phimapi.com/phim/**',route=>route.fulfill({contentType:'application/json',body:JSON.stringify({movie:{...movies[0],content:'Fixture',actor:['Person1','Person2','Person3','Person4','Person5','Missing']},episodes:[]})}));
  let release;const held=new Promise(resolve=>release=resolve);let released=false,calls=0,active=0,max=0;
  await page.route('https://en.wikipedia.org/api/rest_v1/page/summary/**',async route=>{
    calls++;active++;max=Math.max(max,active);if(!released)await held;
    const missing=route.request().url().endsWith('/Missing');
    await route.fulfill({status:missing?404:200,contentType:'application/json',body:JSON.stringify({thumbnail:{source:'https://images.film.test/profile.svg'}})});active--;
  });
  try{
    await page.goto('/movie/phimapi/cau-chuyen-1');await expect(page.locator('.cast-item')).toHaveCount(6);expect(calls).toBe(0);
    await page.locator('.cast-list').scrollIntoViewIfNeeded();await expect.poll(()=>calls).toBe(3);released=true;release();
    await expect(page.locator('.cast-portrait')).toHaveCount(5);expect(max).toBeLessThanOrEqual(3);
    await expect(page.locator('.cast-item').last().locator('.cast-avatar>span')).toBeVisible();
  }finally{released=true;release();}
});

test('HTTP cache giữ tài nguyên có hash và revalidate HTML/module tên cố định',async({page,request})=>{
  const report=JSON.parse(readFileSync('dist/bundle-report.json','utf8'));
  const wasm=report.files.find(file=>file.file.endsWith('.wasm')).file.replace('dist/','/');
  expect((await request.get(wasm)).headers()['cache-control']).toContain('immutable');
  expect((await request.get('/')).headers()['cache-control']).toBe('no-cache');
  expect((await request.get('/assets/player.js')).headers()['cache-control']).toBe('no-cache');
  await page.goto('/robots.txt');
  const sizes=await page.evaluate(async url=>{await (await fetch(url)).arrayBuffer();await (await fetch(url)).arrayBuffer();await new Promise(requestAnimationFrame);return performance.getEntriesByType('resource').filter(e=>new URL(e.name).pathname===url).map(e=>e.transferSize);},wasm);
  expect(sizes).toHaveLength(2);expect(sizes[0]).toBeGreaterThan(0);expect(sizes[1]).toBe(0);
});

test('trận chưa bắt đầu không tự tải iframe và tiêu đề nằm dưới header',async({page})=>{
  await setup(page);await page.goto('/football/watch/1001');
  await expect(page.getByRole('heading',{name:'Chờ giờ bóng lăn'})).toBeVisible();
  await expect(page.locator('iframe')).toHaveCount(0);
  const title=await page.locator('.watch-heading').boundingBox(),header=await page.locator('.site-header').boundingBox();
  expect(title.y).toBeGreaterThanOrEqual(header.y+header.height);
  await page.getByRole('button',{name:'Kiểm tra nguồn trước giờ đấu'}).click();
  await expect(page.locator('iframe')).toHaveAttribute('src','https://embed.film.test/epl-hd');
});

test('module player tải lỗi không để giao diện kết nối vô hạn',async({page})=>{
  await setup(page);
  await page.route('**/assets/player.js',route=>route.fulfill({status:503,contentType:'application/javascript',body:''}));
  await page.route('https://phimapi.com/phim/**',route=>route.fulfill({contentType:'application/json',body:JSON.stringify({movie:movies[0],episodes:[{server_name:'Vietsub',server_data:[{name:'1',link_m3u8:'https://media.film.test/sample.mp4'}]}]})}));
  await page.goto('/watch/phimapi/cau-chuyen-1');
  await expect(page.locator('#player-status')).toHaveAttribute('data-error','true');
  await expect(page.locator('#player-status')).toContainText('Không tải được trình phát');
});
