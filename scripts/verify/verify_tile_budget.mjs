import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 只測圖磚排程與取樣，避開 Vite 資產匯入及 WebGL。
const source = readFileSync(new URL('../../web/gen/sources.js', import.meta.url), 'utf8');
const part = (a, b) => source.slice(source.indexOf(a), source.indexOf(b));
const scheduler = Function('globalThis', `
  ${part('const smallDevice', 'function getZxy')}
  ${part('const lon2x', 'export function tilesFor').replaceAll('export ', '')}
  ${source.slice(source.indexOf('function sampleDEM('))}
  return { loadTile, sampleDEM };
`);
const { loadTile, sampleDEM } = scheduler({});

let active = 0, peak = 0, reads = 0;
async function read() {
  reads++;
  peak = Math.max(++active, peak);
  await new Promise(resolve => setTimeout(resolve, 1));
  active--;
  return 42;
}
const requests = Array.from({ length: 24 }, (_, i) => loadTile(i % 12, read));
assert.deepEqual(await Promise.all(requests), Array(24).fill(42));
assert.equal(reads, 12);
assert.equal(peak, 6);
const mobile = scheduler({navigator:{deviceMemory:4}});
peak = 0;
await Promise.all(Array.from({length:12}, (_,i) => mobile.loadTile(i,read)));
assert.equal(peak,3);
await assert.rejects(loadTile('retry', () => { throw Error('offline'); }), /offline/);
assert.equal(await loadTile('retry', read), 42);

// z12 兩張父磚的像素值由左至右連續。交界處應取兩側像素中心的平均。
const tiles = new Map();
for (const ox of [2047, 2048]) {
  const d = Float32Array.from({ length: 256 ** 2 }, (_, i) => (ox - 2047) * 256 + i % 256);
  tiles.set(`${ox === 2047 ? 4095 : 4096}/4096`, { scale: 0.5, ox, oy: 2048, d });
}
const dem = { z: 13, tiles };
assert.equal(sampleDEM(dem, 0, -0.01), 255.5);
assert.ok(sampleDEM(dem, -0.00001, -0.01) < 255.5);
assert.ok(sampleDEM(dem, 0.00001, -0.01) > 255.5);
console.log('verify_tile_budget: ok');
