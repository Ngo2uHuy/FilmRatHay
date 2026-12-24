import { test, expect } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { setup } from './helpers.mjs';

test('phản hồi UI p95 dưới 100 ms và cache dưới 50 ms', async ({ page }, testInfo) => {
  await setup(page);
  await page.goto('/');
  await expect(page.locator('.movie-card')).toHaveCount(12);
  const ui = await page.evaluate(async () => {
    const samples=[];
    for(let index=0; index<20; index++) {
      const start=performance.now(); document.querySelector('.save-button').click();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      samples.push(performance.now()-start);
    }
    return samples;
  });
  await expect.poll(()=>page.evaluate(()=>localStorage.getItem('filmrathay.cache.ready.v1'))).toBe('1');
  let reloadRequests=0;
  page.on('request',request=>{if(request.url().startsWith('https://phimapi.com/danh-sach/phim-moi-cap-nhat'))reloadRequests++;});
  await page.reload();
  await expect(page.locator('.movie-card')).toHaveCount(12);
  expect(reloadRequests).toBe(0);
  const cache = await page.evaluate(async () => {
    const bridgeUrl=performance.getEntriesByType('resource').find(entry => entry.name.includes('/snippets/') && entry.name.endsWith('/bridge.js')).name;
    const bridge=await import(bridgeUrl);
    const key='https://phimapi.com/danh-sach/phim-moi-cap-nhat?page=1&limit=24';
    const samples=[];
    for(let index=0; index<20; index++){ const start=performance.now(); const value=await bridge.cacheGet(key); if(!value || !JSON.parse(value).items) throw new Error('Cache miss'); samples.push(performance.now()-start); }
    return samples;
  });
  const p95 = values => [...values].sort((a,b)=>a-b)[Math.ceil(values.length*.95)-1];
  const report={scenario:'Chromium release, fixture data, no CPU throttle; click→two animation frames; warm IndexedDB read+JSON parse; not field INP', ui_p95_ms:p95(ui),cache_p95_ms:p95(cache),ui_samples_ms:ui,cache_samples_ms:cache};
  writeFileSync(`test-results/latency-${testInfo.project.name}.json`,JSON.stringify(report,null,2));
  expect(report.ui_p95_ms).toBeLessThanOrEqual(100);
  expect(report.cache_p95_ms).toBeLessThanOrEqual(50);
});
