import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeMediaSettings} from '../public/assets/player.js';

test('player settings validate local storage and reject unsupported rates',()=>{
  const defaults={volume:1,muted:false,rate:1};
  for(const value of [undefined,null,[],42,'invalid',{volume:NaN,rate:100},{volume:2,rate:'1.5'}]) assert.deepEqual(normalizeMediaSettings(value),defaults);
  assert.deepEqual(normalizeMediaSettings({volume:0,muted:true,rate:0.5}),{volume:0,muted:true,rate:0.5});
  assert.deepEqual(normalizeMediaSettings({volume:0.35,muted:false,rate:1.5}),{volume:0.35,muted:false,rate:1.5});
});
