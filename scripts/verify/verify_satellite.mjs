import assert from 'node:assert/strict';
import { b13TileUrl, irBrightnessMode, taipeiTime, tileFor } from '../../web/satellite.js';

const frame = { basetime: '20261214152000', validtime: '20261214152000' };
const taipei = tileFor(121.56, 25.04);
assert.equal(
  b13TileUrl(frame, taipei),
  'https://www.jma.go.jp/bosai/himawari/data/satimg/20261214152000/fd/20261214152000/B13/TBB/5/26/13.jpg',
);
assert.equal(taipeiTime(frame.validtime).text, '2026/12/14 23:20（台灣時間）');
assert.equal(irBrightnessMode(120), 'cloudy');
assert.equal(irBrightnessMode(119.9), 'clear');
const hengchun = tileFor(120.85, 21.9);
assert.equal(hengchun.z, 5);
assert.equal(hengchun.x, 26);
assert.equal(hengchun.y, 14);
console.log('verify_satellite: ok (one z5 JMA B13/TBB tile; no rainfall inference)');
