import test from 'node:test';
import assert from 'node:assert/strict';
import { lowerVariantTrack, normalizeMediaSettings, recordStall } from '../public/assets/player.js';

test('player settings validate local storage and reject unsupported rates',()=>{
  const defaults={volume:1,muted:false,rate:1};
  for(const value of [undefined,null,[],42,'invalid',{volume:NaN,rate:100},{volume:2,rate:'1.5'}]) assert.deepEqual(normalizeMediaSettings(value),defaults);
  assert.deepEqual(normalizeMediaSettings({volume:0,muted:true,rate:0.5}),{volume:0,muted:true,rate:0.5});
  assert.deepEqual(normalizeMediaSettings({volume:0.35,muted:false,rate:1.5}),{volume:0.35,muted:false,rate:1.5});
});

test('chỉ hạ chất lượng khi đứng hình ba lần trong hai phút',()=>{
  let state=recordStall([],0);assert.equal(state.downgrade,false);
  state=recordStall(state.stalls,60000);assert.equal(state.downgrade,false);
  assert.equal(recordStall(state.stalls,130000).downgrade,false);
  assert.equal(recordStall(state.stalls,100000).downgrade,true);
});
test('hạ một bậc độ phân giải và giữ ngôn ngữ',()=>{
  const tracks=[{id:1,width:3840,height:2160,language:'vi',active:true},{id:2,width:1920,height:1080,language:'vi'},{id:3,width:2560,height:1440,language:'en'},{id:4,width:1280,height:720,language:'vi'}];
  assert.equal(lowerVariantTrack(tracks).id,2);
  assert.equal(lowerVariantTrack([tracks[0]]),undefined);
  assert.equal(lowerVariantTrack([]),undefined);
});
