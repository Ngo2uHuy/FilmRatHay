import test from 'node:test';
import assert from 'node:assert/strict';
import { bestVariantTrack, hlsVariantUrls, qualityLabel, srtToVtt } from '../public/assets/player.js';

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
  assert.deepEqual(hlsVariantUrls(master, 'https://media.example/video/index.m3u8'), ['https://media.example/video/3500kb/hls/index.m3u8']);
  assert.deepEqual(hlsVariantUrls('#EXTM3U\n#EXTINF:5,\nsegment.ts', 'https://media.example/video/index.m3u8'), []);
});
test('HLS master nhiều độ phân giải được xếp từ nét nhất xuống', () => {
  const master = '#EXTM3U\n#EXT-X-STREAM-INF:AVERAGE-BANDWIDTH=9,BANDWIDTH=3000000,RESOLUTION=1280x720\n720.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=9000000,RESOLUTION=3840x1600\n4k.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=4000000,RESOLUTION=1920x1080\n1080-low.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=6000000,RESOLUTION=1920x1080\n1080-high.m3u8\n';
  assert.deepEqual(hlsVariantUrls(master, 'https://m.example/index.m3u8').map(url => url.split('/').pop()), ['4k.m3u8', '1080-high.m3u8', '1080-low.m3u8', '720.m3u8']);
});
test('chọn track nét nhất, bitrate cao nhất và giữ ngôn ngữ đang nghe', () => {
  const tracks = [
    { id: 1, width: 1920, height: 1080, bandwidth: 4e6, language: 'vi', active: true },
    { id: 2, width: 1920, height: 1080, bandwidth: 6e6, language: 'vi' },
    { id: 3, width: 3840, height: 2160, bandwidth: 15e6, language: 'vi' },
    { id: 4, width: 3840, height: 2160, bandwidth: 20e6, language: 'en' },
  ];
  assert.equal(bestVariantTrack(tracks).id, 3);
  assert.equal(bestVariantTrack(tracks, 1080).id, 2);
  assert.equal(bestVariantTrack([]), undefined);
});
test('nhãn chất lượng tính cả phim màn ảnh rộng', () => {
  assert.equal(qualityLabel(3840, 1600), '4K');
  assert.equal(qualityLabel(2580, 1080), '2K');
  assert.equal(qualityLabel(1920, 800), '1080p');
  assert.equal(qualityLabel(1440, 1080), '1080p');
});
