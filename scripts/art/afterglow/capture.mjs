// Capture fixed perspective, ground elevations and clock from the same local viewer.
import { launchCloud, routeTiles } from '../cloud.mjs';
import { solarAt } from '../../../web/solar.js';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root = process.env.OUT || 'work/after';
const lon = +(process.env.LON || 120.2025),
  lat = +(process.env.LAT || 22.993),
  size = +(process.env.SIZE || 0.9);
const day = process.env.DATE || '2026-10-01',
  next = new Date(Date.parse(day) + 86400000).toISOString().slice(0, 10);
const view = JSON.parse(
  process.env.CAMERA || JSON.stringify([192, 65, 0.855 * size, [0, 0.01, 0.065 * size]]),
);
const target = root + '/camera.json';
const echoOnly = process.argv.includes('--echo');
const exposures = JSON.parse(fs.readFileSync(new URL('exposures.json', import.meta.url)));
if (fs.existsSync(target)) {
  const saved = JSON.parse(fs.readFileSync(target, 'utf8'));
  if (
    saved.lon !== lon ||
    saved.lat !== lat ||
    (saved.size ?? size) !== size ||
    (saved.frames.length === exposures.length) !== echoOnly ||
    saved.date !== day ||
    JSON.stringify(saved.view) !== JSON.stringify(view)
  )
    throw new Error('Choose an unused OUT directory for a different clock, area or view');
}
const b = await launchCloud();
try {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  await routeTiles(ctx);
  await ctx.addInitScript(() => {
    let x = 31027;
    Math.random = () => (x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 4294967296;
  });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.error(e.message));
  await p.goto(
    (process.env.BASE || 'http://127.0.0.1:4375') + '/web/?lon=' + lon + '&lat=' + lat + '&size=' + size,
    { waitUntil: 'domcontentloaded' },
  );
  await p.waitForFunction(() => Object.keys(window.__dioramaPacks || {}).length, null, {
    timeout: 150000,
  });
  fs.mkdirSync(root + '/sky', { recursive: true });
  let d = await p.evaluate(() => {
    const { meta, roads, landuse, buildings, pois, water, height } = Object.values(
      window.__dioramaPacks,
    )[0];
    return {
      meta,
      roads,
      landuse,
      buildings,
      pois,
      water,
      heights: Array.from(new Float32Array(height)),
    };
  });
  fs.writeFileSync(root + '/local.json', JSON.stringify(d));
  console.log('pack', d.roads.length, d.buildings.length, d.heights.length);
  await p.waitForFunction(
    () => document.querySelector('#viewer')?.contentWindow?.__diorama?.settled,
    null,
    { timeout: 240000 },
  );
  const f = p.frames().find((q) => q.url().includes('viewer.html'));
  await f.evaluate((view) => {
    const a = __diorama;
    a.clean();
    a.setCityFrame(0);
    a.setGlass(false);
    a.setStyle('city');
    a.setTraffic(false);
    a.setCamera(...view);
  }, view);
  const frames = echoOnly ? exposures : [
    ...new Set([
      240,
      720,
      1100,
      ...Array.from({ length: 73 }, (_, i) => 240 + i * 20),
      ...Array.from({ length: 25 }, (_, i) => 290 + i * 5),
      ...Array.from({ length: 25 }, (_, i) => 1010 + i * 5),
    ]),
  ];
  let ref;
  for (let m of frames) {
    const date = m < 1440 ? day : next;
    let out = await f.evaluate(
      ({ date, m }) => {
        const a = __diorama,
          { camera, renderer, model, THREE } = a._dbg();
        if (a.solar()?.date !== date) {
          a.setSolar(date, m % 1440);
          document.querySelector('#dayFilm').checked = true;
        }
        a.setCityFrame((m % 1440) * 0.8);
        camera.clearViewOffset();
        a.renderSync();
        const mat = new THREE.Matrix4()
          .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
          .multiply(model.matrixWorld)
          .toArray();
        return {
          mat,
          solar: a.solar(),
          jpeg: renderer.domElement.toDataURL('image/jpeg', 0.975).split(',')[1],
        };
      },
      { date, m },
    );
    if (!ref) {
      ref = out.mat;
      fs.writeFileSync(
        root + '/camera.json',
        JSON.stringify({ ref, lon, lat, size, view, date, frames: frames.slice().sort((a, b) => a - b) }),
      );
    }
    assert(ref.every((a, i) => Math.abs(a - out.mat[i]) < 0.000001));
    assert(Math.abs(solarAt(lon, lat, date, m % 1440).altitude - out.solar.el) < 0.00001);
    fs.writeFileSync(root + '/sky/' + m + '.jpg', Buffer.from(out.jpeg, 'base64'));
    console.log('frame', m);
  }
} finally {
  await b.close();
}
