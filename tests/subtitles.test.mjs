import test from 'node:test';
import assert from 'node:assert/strict';
import { hlsVariantUrl, srtToVtt } from '../public/assets/player.js';

test('SRT conversion preserves cue contents and normalizes only timestamps', () => {
  const value = '\uFEFF1\r\n00:01:02,345 --> 00:01:04,678\r\nXin chào, thế giới!\r\n\r\n2\r\n00:01:05,000 --> 00:01:06,900\r\nDòng thứ hai';
  const result = srtToVtt(value);
  assert.ok(result.startsWith('WEBVTT\n\n1\n00:01:02.345 --> 00:01:04.678'));
  assert.ok(result.includes('Xin chào, thế giới!'));
  assert.ok(!result.includes('\r'));
});
test('WebVTT input keeps cue settings and styling', () => {
  const value = 'WEBVTT\n\n00:00:01.000 --> 00:00:03.000 align:start\n<i>Chào bạn</i>';
  assert.equal(srtToVtt(value), value);
});
test('HLS master không khai báo codec vẫn chọn được playlist biến thể', () => {
  const master = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=3500000\n3500kb/hls/index.m3u8\n';
  assert.equal(hlsVariantUrl(master, 'https://media.example/video/index.m3u8'), 'https://media.example/video/3500kb/hls/index.m3u8');
  assert.equal(hlsVariantUrl('#EXTM3U\n#EXTINF:5,\nsegment.ts', 'https://media.example/video/index.m3u8'), null);
});
