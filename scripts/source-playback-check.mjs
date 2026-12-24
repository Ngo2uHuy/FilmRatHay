import {chromium,expect} from '@playwright/test';
import {spawn} from 'node:child_process';
import {writeFileSync} from 'node:fs';

const server=spawn(process.execPath,['scripts/serve.mjs'],{env:{...process.env,PORT:'4175'},stdio:['ignore','pipe','pipe'],windowsHide:true});
const report={checked_at_utc:new Date().toISOString(),movie:{},football:{}};
let browser;
try{
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('Preview timeout')),10000);server.stdout.once('data',()=>{clearTimeout(timer);resolve();});server.once('error',reject);});
  browser=await chromium.launch({headless:true});
  const context=await browser.newContext({baseURL:'http://127.0.0.1:4175',acceptDownloads:false});
  const page=await context.newPage();
  page.on('popup',popup=>popup.close());
  try{
    await page.goto('/watch/phimapi/detective-conan-the-bride-of-halloween');
    const video=page.locator('video');
    await expect(video).toBeVisible({timeout:15000});
    await expect.poll(()=>video.evaluate(video=>video.readyState),{timeout:20000}).toBeGreaterThanOrEqual(2);
    await video.evaluate(async video=>{video.muted=true;await video.play();});
    await expect.poll(()=>video.evaluate(video=>video.currentTime)).toBeGreaterThan(0.1);
    report.movie=await video.evaluate(video=>({pass:true,current_time:video.currentTime,width:video.videoWidth,height:video.videoHeight,media_host:new URL(video.currentSrc).host,scope:'Live API source, muted playback observed briefly; no full movie downloaded'}));
    await video.evaluate(video=>video.pause());
  }catch(error){report.movie={pass:false,error:error.message,player_status:await page.locator('#player-status').textContent().catch(()=>null),media_error:await page.locator('video').evaluate(video=>({code:video.error?.code,message:video.error?.message,host:video.currentSrc?new URL(video.currentSrc).host:''})).catch(()=>null)};}
  try{
    await page.goto('/football?tab=streams');
    await expect(page.locator('.football-stream-card').first()).toBeVisible({timeout:20000});
    await page.locator('.football-stream-card').first().click();
    const gate=page.getByRole('link',{name:'Mở player ở tab mới'});
    await expect.poll(async()=>await gate.count()+await page.locator('iframe').count(),{timeout:15000}).toBeGreaterThan(0);
    if(await gate.count()){
      report.football={embedded_playback_verified:false,mode:'external_tab',embed_host:new URL(await gate.getAttribute('href')).host,iframe_count:await page.locator('iframe').count(),scope:'Provider rejects embedding even without sandbox in the diagnostic run. External link is offered; playback in a separate tab was not verified.'};
      await page.screenshot({path:'docs/screenshots/football-player-live.png',fullPage:true});
    }else{
    await expect(page.locator('iframe')).toBeVisible({timeout:15000});
    report.football.embed_host=new URL(await page.locator('iframe').getAttribute('src')).host;
    report.football.sandboxed=await page.locator('iframe').getAttribute('sandbox')!==null;
    await expect.poll(async()=>{
      for(const frame of page.frames().filter(frame=>frame.parentFrame())){
        try{const video=frame.locator('video').first();
        if(await video.count()){const state=await video.evaluate(video=>({ready_state:video.readyState,width:video.videoWidth,height:video.videoHeight}));if(state.ready_state>=2){report.football.media=state;return true;}}}catch{/* Provider frames may redirect while loading. Re-read the frame list. */}
      }
      return false;
    },{timeout:20000}).toBe(true);
    report.football.pass=true;
    await page.screenshot({path:'docs/screenshots/football-player-live.png',fullPage:true});
    }
  }catch(error){report.football.pass=false;report.football.error=error.message;report.football.scope='External provider iframe availability at observation time; only the approved player exception may run without sandbox.';report.football.frames=[];for(const frame of page.frames().filter(frame=>frame.parentFrame())){try{report.football.frames.push({host:new URL(frame.url()).host,title:await frame.title(),text:(await frame.locator('body').innerText({timeout:2000})).slice(0,900),buttons:await frame.getByRole('button').allTextContents()});}catch{}}await page.screenshot({path:'docs/screenshots/football-player-live.png',fullPage:true});}
  await context.close();
}finally{await browser?.close();server.kill();writeFileSync('docs/source-playback-check.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));}
if(!report.movie.pass)process.exitCode=1;
