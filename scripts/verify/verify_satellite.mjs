import assert from 'node:assert/strict';
import { b13TileUrl, infraredToneObservation, taipeiTime, tileFor } from '../../web/satellite.js';
import { createWeather } from '../../web/weather.js';

const frame = { basetime: '20261214152000', validtime: '20261214152000' };
const taipei = tileFor(121.56, 25.04);
assert.equal(
  b13TileUrl(frame, taipei),
  'https://www.jma.go.jp/bosai/himawari/data/satimg/20261214152000/fd/20261214152000/B13/TBB/5/26/13.jpg',
);
assert.equal(taipeiTime(frame.validtime).text, '2026/12/14 23:20（台灣時間）');
const darkTone = infraredToneObservation(70, 0);
assert.equal(darkTone.toneSignal, 0);
assert.equal(darkTone.sceneCloudStrength, 0.1);
assert.match(darkTone.summary, /偏暗/);
const brightTone = infraredToneObservation(180, 1);
assert.equal(brightTone.toneSignal, 1);
assert.ok(Math.abs(brightTone.sceneCloudStrength - 0.8) < 1e-12);
assert.match(brightTone.summary, /偏亮/);
const weather = createWeather(1000, 200);
weather.setMode('rain', true);
assert.equal(weather.uniforms.uRain.value, 1);
assert.equal(weather.applySatelliteObservation(brightTone, true), true);
assert.equal(weather.mode(), 'satellite');
assert.ok(Math.abs(weather.uniforms.uCloud.value - 0.8) < 1e-12);
assert.equal(weather.uniforms.uRain.value, 0);
assert.equal(weather.applySatelliteObservation(null, true), false);
const hengchun = tileFor(120.85, 21.9);
assert.equal(hengchun.z, 5);
assert.equal(hengchun.x, 26);
assert.equal(hengchun.y, 14);
console.log('verify_satellite: ok (one z5 JMA B13/TBB tile; image-tone signal only, no rainfall inference)');
