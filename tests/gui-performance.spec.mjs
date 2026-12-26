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

test('header bảo mật có mặt và CSP không chặn tài nguyên của trang',async({page,request})=>{
  const headers=(await request.get('/')).headers();
  expect(headers['content-security-policy']).toContain("frame-ancestors 'self'");
  expect(headers['permissions-policy']).toContain('camera=()');
  const blocked=[];page.on('console',entry=>{if(/Content Security Policy/i.test(entry.text()))blocked.push(entry.text());});
  await setup(page,{playback:'hls'});
  await page.goto('/');await expect(page.locator('.movie-card')).toHaveCount(12);
  await page.goto('/watch/phimapi/cau-chuyen-1');
  await expect.poll(()=>page.locator('video').evaluate(v=>v.readyState),{timeout:15000}).toBeGreaterThanOrEqual(2);
  await page.goto('/football/watch/1001');await expect(page.locator('.watch-heading')).toBeVisible();
  expect(blocked).toEqual([]);
  await page.evaluate(()=>{window.__inline=false;const script=document.createElement('script');script.textContent='window.__inline=true';document.head.append(script);});
  expect(await page.evaluate(()=>window.__inline)).toBe(false);
});

test('canonical theo từng trang, trang xem trỏ về trang phim',async({page})=>{
  await setup(page);
  const canonical=page.locator('link[rel="canonical"]'),origin=new URL(test.info().project.use.baseURL).origin;
  await page.goto('/explore?type=single&page=1');await expect(canonical).toHaveAttribute('href',`${origin}/explore?type=single`);
  await page.locator('.movie-title').first().click();await expect(canonical).toHaveAttribute('href',`${origin}/movie/phimapi/cau-chuyen-1`);
  await page.goto('/watch/phimapi/cau-chuyen-1?server=0&episode=1');await expect(canonical).toHaveAttribute('href',`${origin}/movie/phimapi/cau-chuyen-1`);
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content',`${origin}/movie/phimapi/cau-chuyen-1`);
  await expect(canonical).toHaveCount(1);
});

const expireCache=page=>page.evaluate(()=>new Promise((resolve,reject)=>{
  const open=indexedDB.open('filmrathay-cache-v2');open.onerror=()=>reject(open.error);
  open.onsuccess=()=>{const tx=open.result.transaction('responses','readwrite'),store=tx.objectStore('responses'),all=store.getAll();
    all.onsuccess=()=>{for(const item of all.result)store.put({...item,expires:Date.now()-1000});};
    tx.oncomplete=()=>{open.result.close();resolve(all.result.length);};tx.onerror=()=>reject(tx.error);};
}));

test('danh mục hết hạn hiện ngay từ cache rồi cập nhật ở nền, nguồn lỗi vẫn dùng được',async({page})=>{
  await setup(page);await page.goto('/');await expect(page.locator('.movie-card')).toHaveCount(12);
  await expect.poll(()=>page.evaluate(()=>localStorage.getItem('filmrathay.cache.ready.v1'))).toBe('1');
  expect(await expireCache(page)).toBeGreaterThan(0);
  let release;const held=new Promise(resolve=>release=resolve);let calls=0;
  const list='https://phimapi.com/danh-sach/**';
  await page.route(list,async route=>{calls++;await held;await route.fulfill({contentType:'application/json',body:JSON.stringify({items:[{...movies[0],name:'Phim Vừa Cập Nhật'},...movies.slice(1)],pagination:{currentPage:1,totalPages:1,totalItems:12}})});});
  await page.reload();
  await expect(page.locator('.hero h1')).toHaveText('Những Ngày Rực Rỡ');
  release();await expect(page.locator('.hero h1')).toHaveText('Phim Vừa Cập Nhật');
  await page.waitForTimeout(500);expect(calls).toBe(1);
  await expireCache(page);await page.unroute(list);
  await page.route(list,route=>{calls++;return route.fulfill({status:503,body:'{}'});});
  await page.reload();await expect(page.locator('.hero h1')).toHaveText('Phim Vừa Cập Nhật');
  await expect.poll(()=>calls).toBe(2);await page.waitForTimeout(500);expect(calls).toBe(2);
  await expect(page.locator('.movie-card')).toHaveCount(12);
});

test('cache chỉ giữ 40 bản ghi mới nhất',async({page})=>{
  await setup(page);await page.goto('/');await expect(page.locator('.movie-card')).toHaveCount(12);
  const keys=await page.evaluate(async()=>{
    const bridge=await import(performance.getEntriesByType('resource').find(entry=>entry.name.includes('/snippets/')&&entry.name.endsWith('/bridge.js')).name);
    for(let i=0;i<45;i++)await bridge.cachePut(`k${i}`,'{}',1000+i);
    return new Promise(resolve=>{const open=indexedDB.open('filmrathay-cache-v2');open.onsuccess=()=>{const all=open.result.transaction('responses').objectStore('responses').getAllKeys();all.onsuccess=()=>resolve(all.result);};});
  });
  expect(keys).toHaveLength(40);expect(keys).toContain('k44');expect(keys).not.toContain('k0');
});

test('API gọi từ HTML trước WASM và ứng dụng dùng lại, không gọi lần hai',async({page})=>{
  await setup(page);const calls=[];
  page.on('request',request=>{if(/^https:\/\/(phimapi\.com|phim\.nguonc\.com)\//.test(request.url()))calls.push(request.url());});
  let release;const held=new Promise(resolve=>release=resolve);
  await page.route('**/*.wasm',async route=>{await held;await route.continue();});
  try{
    await page.goto('/',{waitUntil:'commit'});
    await expect.poll(()=>calls.length).toBe(1);
  }finally{release();}
  await expect(page.locator('.movie-card')).toHaveCount(12);expect(calls).toHaveLength(1);
  calls.length=0;await page.goto('/movie/phimapi/cau-chuyen-1');
  await expect(page.locator('.detail-hero h1')).toBeVisible();expect(calls).toEqual(['https://phimapi.com/phim/cau-chuyen-1']);
  calls.length=0;await page.goto('/movie/nguonc/cau-chuyen-1');
  await expect.poll(()=>calls.length).toBeGreaterThan(0);await page.waitForTimeout(300);
  expect(calls).toEqual(['https://phim.nguonc.com/api/film/cau-chuyen-1']);
});

test('chạm vào phim tải trước chi tiết và chỉ gọi API một lần',async({page})=>{
  await setup(page);await page.goto('/');await expect(page.locator('.movie-card')).toHaveCount(12);
  const calls=[];page.on('request',request=>{if(request.url().startsWith('https://phimapi.com/phim/'))calls.push(request.url());});
  const card=page.locator('.movie-title').nth(2);
  await card.scrollIntoViewIfNeeded();await card.dispatchEvent('pointerdown');await expect.poll(()=>calls.length).toBe(1);
  await card.click();await expect(page.locator('.detail-hero h1')).toHaveText('Câu Chuyện Thứ 3');
  expect(calls).toEqual(['https://phimapi.com/phim/cau-chuyen-3']);
});

test('thư viện player và chat có hash được cache lâu dài',async({request})=>{
  const vendors=JSON.parse(readFileSync('dist/bundle-report.json','utf8')).files.map(file=>file.file).filter(name=>/shaka-player|mqtt/.test(name));
  expect(vendors).toHaveLength(3);
  for(const name of vendors)expect((await request.get(name.replace('dist/','/'))).headers()['cache-control']).toContain('immutable');
});

test('chat ngoài màn hình không tải thư viện cho tới khi cuộn tới',async({page})=>{
  await page.setViewportSize({width:390,height:300});await setup(page);
  const calls=[];page.on('request',request=>{if(request.url().includes('mqtt.min'))calls.push(request.url());});
  await page.goto('/watch/phimapi/cau-chuyen-1');
  await expect.poll(()=>page.locator('video').evaluate(v=>v.readyState)).toBeGreaterThanOrEqual(2);
  await page.waitForTimeout(3000);expect(calls).toHaveLength(0);
  await page.locator('.chat-panel').scrollIntoViewIfNeeded();
  await expect(page.locator('.chat-panel')).toHaveAttribute('data-connected','true');expect(calls).toHaveLength(1);
});
