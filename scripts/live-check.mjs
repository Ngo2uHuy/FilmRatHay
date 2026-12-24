import { chromium, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { setup } from '../tests/helpers.mjs';

const port = '4174', baseURL = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT: port }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
const report = { checked_at_utc: new Date().toISOString(), movies: {}, football: {}, relay: {} };
let browser;
try {
  await new Promise((resolve, reject) => { const timeout=setTimeout(()=>reject(new Error('Preview timeout')),10000); server.stdout.once('data',()=>{clearTimeout(timeout);resolve();}); server.once('error',reject); server.once('exit',code=>reject(new Error(`Preview exited ${code}`))); });
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  const errors=[]; page.on('pageerror',error=>errors.push(error.message));
  mkdirSync('docs/screenshots',{recursive:true});
  try {
    await page.goto('/');
    await expect(page.locator('.movie-card').first()).toBeVisible({timeout:20000});
    report.movies.phimapi_cards=await page.locator('.movie-card').count();
    report.movies.featured=await page.locator('.hero h1').innerText();
    await page.screenshot({path:'docs/screenshots/home-live.png',fullPage:true});
    await page.goto('/search?q=conan');
    await expect(page.locator('.movie-card').first()).toBeVisible({timeout:20000});
    report.movies.search_results_on_page=await page.locator('.movie-card').count();
    await page.locator('.movie-title').first().click();
    await expect(page.locator('.detail-info h1')).toBeVisible({timeout:20000});
    report.movies.detail=await page.locator('.detail-info h1').innerText();
    report.movies.detail_episode_links=await page.locator('.episode-grid a').count();
    await page.goto('/settings');
    await page.getByRole('combobox',{name:'Nguồn API'}).selectOption('nguonc');
    await page.goto('/');
    await expect(page.locator('.movie-card').first()).toBeVisible({timeout:20000});
    report.movies.nguonc_cards=await page.locator('.movie-card').count();
    await page.locator('.movie-title').first().click();
    await expect(page.locator('.detail-info h1')).toBeVisible({timeout:20000});
    report.movies.nguonc_detail=await page.locator('.detail-info h1').innerText();
    report.movies.nguonc_episode_links=await page.locator('.episode-grid a').count();
    report.movies.pass=true;
  } catch(error) { report.movies.error=error.message; report.movies.url=page.url(); report.movies.visible_text=await page.locator('main').innerText(); await page.screenshot({path:'docs/screenshots/movie-live-error.png',fullPage:true}); report.movies.pass=false; }
  try {
    await page.goto('/football');
    await expect(page.locator('.match-card').first()).toBeVisible({timeout:20000});
    report.football.epl_matches=await page.locator('.match-card').count();
    await page.goto('/football?league=vleague');
    await expect(page.locator('.match-card').first()).toBeVisible({timeout:20000});
    report.football.vleague_matches=await page.locator('.match-card').count();
    await page.goto('/football?tab=streams');
    await expect(page.locator('.football-stream-card').first()).toBeVisible({timeout:20000});
    report.football.source_cards=await page.locator('.football-stream-card').count();
    report.football.source_example=await page.locator('.football-stream-card h3').first().innerText();
    await page.screenshot({path:'docs/screenshots/football-live.png',fullPage:true});
    report.football.pass=true;
  } catch(error) { report.football.error=error.message; report.football.pass=false; }
  report.page_errors=errors;
  await context.close();

  // Two isolated anonymous clients; random room, synthetic messages, server caching disabled.
  const room=`relay-test-${randomUUID()}`;
  const a=await browser.newContext({baseURL}), b=await browser.newContext({baseURL});
  const sender=await a.newPage(), receiver=await b.newPage();
  try {
    await setup(sender,{realRelay:true}); await setup(receiver,{realRelay:true});
    const relayErrors=[]; report.relay.browser_errors=relayErrors;
    sender.on('console',message=>{if(message.type()==='error')relayErrors.push(message.text().slice(0,300));});
    await sender.goto(`/watch/phimapi/${room}`); await receiver.goto(`/watch/phimapi/${room}`);
    await expect(sender.locator('.chat-panel')).toHaveAttribute('data-connected','true',{timeout:20000});
    await expect(receiver.locator('.chat-panel')).toHaveAttribute('data-connected','true',{timeout:20000});
    await sender.getByRole('textbox',{name:'Nhập tin nhắn'}).fill('Kiểm thử kết nối realtime 🍿');
    const start=Date.now();
    await sender.getByRole('button',{name:'Gửi tin nhắn'}).click();
    await expect(receiver.locator('.chat-message p')).toHaveText('Kiểm thử kết nối realtime 🍿',{timeout:15000});
    report.relay.delivery_observed_ms=Date.now()-start;
    const late=await browser.newContext({baseURL});
    try {
      const latePage=await late.newPage();await setup(latePage,{realRelay:true});
      await latePage.goto(`/watch/phimapi/${room}`);
      await expect(latePage.locator('.chat-panel')).toHaveAttribute('data-connected','true',{timeout:20000});
      await new Promise(resolve=>setTimeout(resolve,800));
      report.relay.retained_message_replayed=await latePage.locator('.chat-message').count()>0;
      if(report.relay.retained_message_replayed)throw new Error('Broker replayed a non-retained message');
    } finally {await late.close();}
    report.relay.clients=3;report.relay.server='broker.emqx.io:8084';report.relay.protocol='MQTT over secure WebSocket, QoS 0, retain false, clean session';report.relay.pass=true;
  } catch(error) { report.relay.error=error.message;report.relay.feedback=await sender.locator('[data-chat-feedback]').textContent().catch(()=>null);report.relay.sender_messages=await sender.locator('.chat-message').count();report.relay.pass=false; }
  finally { await a.close();await b.close(); }
} catch(error) { report.error=error.message; }
finally {
  await browser?.close(); server.kill();
  writeFileSync('docs/live-check.json',JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
}
if(!report.movies.pass || !report.football.pass || !report.relay.pass || report.page_errors?.length)process.exitCode=1;
