// 選擇模型已找到的觀察點，檢視模型內的飛鳥及蒸氣，並保留同鏡位空景。
// BASE=http://127.0.0.1:4386 node scripts/art/life-shots.mjs [jiufen]
import { launchCloud } from './cloud.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const pack = process.argv[2] || 'jiufen',
  dir = 'work/art-direction/life';
fs.mkdirSync(dir, { recursive: true });
const browser = await launchCloud();
const errors = [];
try {
  const page = await browser.newPage({
    viewport: { width: 800, height: 450 },
    reducedMotion: 'no-preference',
    timezoneId: 'UTC',
  });
  await page.addInitScript(() => localStorage.setItem('diorama.quality', 'fine'));
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (m) => {
    if (/shader error|error validating|three.webglprogram/i.test(m.text())) errors.push(m.text());
  });
  await page.route(/^https:\/\//, (r) => r.abort());
  await page.goto(
    (process.env.BASE || 'http://127.0.0.1:4386') +
      '/web/viewer.html?style=city&pack=' +
      encodeURIComponent(pack),
    { waitUntil: 'domcontentloaded' },
  );
  await page.waitForFunction(() => window.__diorama?.settled, null, { timeout: 180000 });
  const stats = await page.evaluate(() => {
    const d = __diorama;
    d.clean();
    d.setStudio('off', 'sun', 85);
    d.setGlass(false);
    d.setCityFrame(504);
    d.setTime(0.4);
    d._dbg().camera.clearViewOffset();
    d.renderSync();
    return d.life();
  });
  assert.ok(stats?.route || stats?.site, '此包沒有合適落點');
  console.log(pack, stats);
  const shots = [];
  for (const kind of ['flock', 'steam']) {
    const point = kind === 'flock' ? stats.route : stats.site;
    if (!point) continue;
    const { x, y, z, s, c } = point;
    const view =
      kind === 'flock'
        ? [
            (Math.atan2(-s, c) * 180) / Math.PI,
            37,
            0.115,
            [(x - 12 * s - 9 * c) * 0.001, (z + 3) * 0.001, (-y - 12 * c + 9 * s) * 0.001],
          ]
        : [152, 32, 0.079, [(x + 3) * 0.001, (z + 6) * 0.001, (-y + 2) * 0.001]];
    for (const frame of [0, kind === 'flock' ? 504 : 912]) {
      const { image, ...details } = await page.evaluate(
        ({ view, frame }) => {
          const d = __diorama;
          d.setCamera(...view);
          d.setCityFrame(frame);
          const { camera, renderer } = d._dbg();
          camera.clearViewOffset();
          d.renderSync();
          return {
            image: renderer.domElement.toDataURL('image/png').split(',')[1],
            life: d.life(),
            camera: d.camera(),
          };
        },
        { view, frame },
      );
      assert.deepEqual(details.life.visible, frame ? [kind] : []);
      const file = pack + '-' + kind + '-' + frame + '.png';
      fs.writeFileSync(dir + '/' + file, Buffer.from(image, 'base64'));
      shots.push({ file, frame, ...details });
      console.log(file);
    }
  }
  fs.writeFileSync(dir + '/' + pack + '.json', JSON.stringify({ pack, shots, errors }, null, 2));
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
