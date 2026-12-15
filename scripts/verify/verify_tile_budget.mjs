import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 只測圖磚排程與取樣，避開 Vite 資產匯入及 WebGL。
const source = readFileSync(new URL('../../web/gen/sources.js', import.meta.url), 'utf8');
const part = (a, b) => source.slice(source.indexOf(a), source.indexOf(b));
const scheduler = Function('globalThis', 'SRC_FILES', `
  ${part('const smallDevice', 'function getZxy')}
  ${part('const lon2x', 'export function tilesFor').replaceAll('export ', '')}
  ${source.slice(source.indexOf('function sampleDEM('))}
  return { loadTile, sampleDEM };
`);
const { loadTile, sampleDEM } = scheduler({}, {});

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
assert.equal(await loadTile('versioned', read, true), 42);
assert.equal(await loadTile('versioned', read, true), 42);
assert.equal(reads, 13);
assert.equal(await loadTile('mutable', read), 42);
assert.equal(await loadTile('mutable', read), 42);
assert.equal(reads, 15);
const cacheReads = reads;
for (let i = 0; i < 24; i++) await loadTile(`lru-${i}`, read, true);
await loadTile('versioned', read, true);
assert.equal(reads, cacheReads + 25);
const mobile = scheduler({navigator:{deviceMemory:4}}, {});
peak = 0;
await Promise.all(Array.from({length:12}, (_,i) => mobile.loadTile(i,read)));
assert.equal(peak,3);
const order = [];
await Promise.all(['dem','buildings','osm'].flatMap(layer =>
  [0,1,2].map(i => mobile.loadTile(layer+i, () => order.push(layer+i), false, layer))));
assert.deepEqual(order.slice(0,3), ['dem0','buildings0','osm0']);
// 低記憶體環境僅容納一張 3 MiB 圖磚，大於預算的單張不留存。
let loads = 0;
const sized = mib => async () => ({ id: ++loads, data: { byteLength: mib * 1048576 } });
for (const key of ['a','b','b','a']) await mobile.loadTile(key, sized(3), true);
assert.equal(loads, 3);
for (let i = 0; i < 2; i++) await mobile.loadTile('huge', sized(5), true);
assert.equal(loads, 5);
// 32 個獨立工作階段，快取不可跨客戶端；相鄰第二次選區只需補 4 張新磚。
const users = Array.from({length:32}, () => scheduler({}, {}));
await Promise.all(users.map(async ({loadTile}, id) => {
  let sent = 0;
  const tile = async key => { sent++; return [id,key]; };
  for (const start of [0,4]) {
    const tasks = Array.from({length:24}, (_,i) => {
      const key = start + i % 12;
      return loadTile(key, () => tile(key), true).then(v => assert.deepEqual(v, [id,key]));
    });
    await Promise.all(tasks);
  }
  assert.equal(sent, 16);
}));
let failed = 0;
await assert.rejects(loadTile('retry', () => { failed++; throw Error('offline'); }, true), /offline/);
assert.equal(await loadTile('retry', () => { failed++; return 42; }, true), 42);
assert.equal(failed, 2);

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


// Exercise the packaged island header, including non-4-byte-aligned records.
const reliefBytes=readFileSync(new URL('../../web/gen/island-relief.bin',import.meta.url));
const readPatch=Function('loadTile',part('async function readRelief','export async function readDEM').replace('import.meta.url','null')+';return readRelief;')(
  async()=>({data:reliefBytes.buffer.slice(reliefBytes.byteOffset,reliefBytes.byteOffset+reliefBytes.byteLength)}));
const nangan=await readPatch([119.94,26.143,119.958,26.159]);
const green=await readPatch([121.484,22.659,121.50,22.675]);
assert.ok(nangan && green);
assert.equal(await readPatch([119.5,26.143,119.958,26.159]),null);
assert.equal(await readPatch([121.55,25.02,121.57,25.04]),null);
assert.equal(sampleDEM({...dem,relief:nangan},0,-.01),255.5);
const sample=(relief,x,y)=>sampleDEM({...dem,relief},(relief.x+x)/3600,(relief.y-y)/3600);
assert.ok(Math.abs(sample({...green,z:new Int16Array([10,20,30,40]),w:2,h:2},.5,.5)-2.5)<1e-7);
assert.ok(sampleDEM({...dem,relief:green},121.492,22.667)>0);
console.log('verify_tile_budget: ok');
