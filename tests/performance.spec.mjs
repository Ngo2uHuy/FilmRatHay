import { test, expect } from '@playwright/test';
import { setup } from './helpers.mjs';
import { writeFileSync } from 'node:fs';

test('ngân sách render với CPU 4x, 10 Mbps và RTT 150 ms', async ({ page, context }, testInfo) => {
  await setup(page);
  const session = await context.newCDPSession(page);
  await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await session.send('Network.enable');
  await session.send('Network.emulateNetworkConditions', { offline: false, downloadThroughput: 1250000, uploadThroughput: 625000, latency: 150 });
  await page.addInitScript(() => {
    window.__metrics = { lcp: 0, cls: 0, longTasks: [] };
    new PerformanceObserver(list => { const entry=list.getEntries().at(-1);window.__metrics.lcp=entry.startTime;window.__metrics.lcp_element=entry.element?.tagName;window.__metrics.lcp_load_ms=entry.loadTime;window.__metrics.lcp_render_ms=entry.renderTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver(list => { for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.__metrics.cls += entry.value; }).observe({ type: 'layout-shift', buffered: true });
    new PerformanceObserver(list => { window.__metrics.longTasks.push(...list.getEntries().map(entry => entry.duration)); }).observe({ type: 'longtask', buffered: true });
  });
  await page.goto('/');
  await expect(page.locator('.hero h1')).toHaveText('Những Ngày Rực Rỡ');
  await expect.poll(() => page.evaluate(() => window.__metrics.lcp)).toBeGreaterThan(0);
  await page.locator('.hero h1').click();
  const metrics = await page.evaluate(() => ({ ...window.__metrics, wasmBytes: performance.getEntriesByType('resource').filter(entry => entry.name.endsWith('.wasm')).reduce((sum, entry) => sum + entry.encodedBodySize, 0), resources: performance.getEntriesByType('resource').filter(entry => /\.(wasm|js|css)$/.test(entry.name)).map(entry => ({ name: new URL(entry.name).pathname, start: entry.startTime, duration: entry.duration, bytes: entry.encodedBodySize })), width: innerWidth, hasPlayerScript: performance.getEntriesByType('resource').some(entry => entry.name.includes('shaka-player')) }));
  writeFileSync(`test-results/performance-${testInfo.project.name}.json`, JSON.stringify({ scenario: 'Cold cache, API/image fixtures, Chromium, CPU 4x, 10Mbps, latency 150ms; lab observation, not field INP', ...metrics }, null, 2));
  expect(metrics.hasPlayerScript).toBe(false);
  expect(metrics.resources.some(entry=>entry.name.includes('/assets/player.js'))).toBe(false);
  expect(metrics.cls).toBeLessThanOrEqual(0.1);
  expect(metrics.lcp).toBeLessThanOrEqual(2500);
});
