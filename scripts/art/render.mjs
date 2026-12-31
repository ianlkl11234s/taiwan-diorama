import { benchmark } from './benchmark.mjs';
import { film } from './film.mjs';
import { launchCloud, routeTiles } from './cloud.mjs';
import { solarDay } from '../../web/solar.js';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const out = 'work/art-direction',
  stage = process.argv[2] || 'probe',
  width = +(process.env.W || 768);
const sites =
  stage === 'blind'
    ? [
        ['banqiao', 121.462, 25.011, 1.2, 125, 0.05],
        ['pinglin', 121.70466, 24.9055, 1.6, 153, 0.08],
        ['huwei', 120.431, 23.708, 1.8, 100, 0.015],
        ['keelung', 121.744, 25.153, 2, 330, 0.06],
        ['magong', 119.567, 23.566, 1.6, 265, 0.025],
        ['sanchong', 121.484, 25.061, 0.9, 214, 0.025],
        ['sanxing', 121.703, 24.676, 1.8, 235, 0.018],
      ]
    : [
        ['xinyi', 121.5645, 25.0335, 1.4, 147, 0.09],
        ['jiufen', 121.8442, 25.1095, 1.4, 330, 0.214],
        ['tainan', 120.2025, 22.993, 0.9, 208, 0.02],
        ['chishang', 121.225, 23.097, 3, 238, 0.035],
        ['harbor', 120.29005, 22.5959, 2.2, 134, 0.03],
        ['lanyu', 121.5106, 22.053, 2, 255, 0.06],
      ];
for (const d of [stage, 'reports', 'cache']) fs.mkdirSync(out + '/' + d, { recursive: true });
const browser = await launchCloud();
const ctx = await browser.newContext({
  viewport: { width, height: (width * 9) / 16 },
  timezoneId: 'UTC',
  reducedMotion: 'no-preference',
});
await ctx.addInitScript(() => {
  let x = 31027;
  Math.random = () => (x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 4294967296;
});
await routeTiles(ctx);
for (const [id, lon, lat, size, az, y] of sites) {
  if (process.argv[3] && !process.argv.slice(3).includes(id)) continue;
  const p = await ctx.newPage(),
    start = Date.now();
  const errors = [];
  p.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(id, e);
  });
  p.on('console', (m) => {
    if (['warning', 'error'].includes(m.type()) && !/automatic fallback|GPU stall/.test(m.text())) {
      if (/Shader Error|VALIDATE_STATUS|WebGL: INVALID/.test(m.text())) errors.push(m.text());
      console.warn(id, m.text().slice(0, 1300));
    }
  });
  p.on('requestfailed', (r) => {
    if (!r.url().includes('map') && !r.url().includes('google')) console.log(r.url(), r.failure());
  });
  try {
    await p.goto(
      (process.env.BASE || 'http://127.0.0.1:4386') + '/web/?lon=' + lon + '&lat=' + lat + '&size=' + size,
      { waitUntil: 'domcontentloaded' },
    );
    await p.waitForFunction(() => Object.keys(window.__dioramaPacks || {}).length, null, { timeout: 70000 });
    const gen = Date.now() - start;
    console.log(id, 'generated', gen);
    await p.waitForFunction(
      () =>
        document.body.classList.contains('loaded') &&
        document.querySelector('#viewer').contentWindow.__diorama?.ready,
      null,
      { timeout: 240000 },
    );
    const ready = Date.now() - start;
    const f = p.frames().find((x) => x.url().includes('viewer.html'));
    await f.waitForFunction(
      () => __diorama.settled && !document.querySelector('#farmStatus')?.textContent.includes('讀取'),
      null,
      { timeout: 300000 },
    );
    const stats = await f.evaluate(() => {
      const d = __diorama;
      d.clean();
      d.setCityFrame(0);
      d.setGlass(false);
      d.setStyle('city');
      const { renderer, terrain, blds, model } = d._dbg(),
        gl = renderer.getContext(),
        pack = Object.values(parent.__dioramaPacks)[0];
      return {
        renderer: gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),
        height: pack.meta.height,
        center: pack.meta.center,
        size: pack.meta.size_m,
        buildings: blds.length,
        roads: pack.roads.length,
        terrain: terrain.geometry.attributes.position.count,
        landscape: d.landscape(),
        farm: document.querySelector('#farmStatus').textContent,
        scale: model.scale.x,
        pos: model.position.toArray(),
        view: d.camera(),
      };
    });
    console.log(id, ready, stats.buildings, stats.height, stats.farm);
    if (!stats.terrain || !stats.buildings || !stats.roads || stats.size !== size * 1000)
      throw new Error('check coverage ' + JSON.stringify(stats));
    const date = '2026-10-01',
      sun = solarDay(lon, lat, date);
    const times = [sun.sunrise - 24, sun.sunrise, sun.noon, sun.golden, sun.blue, 1245];
    const report = {
      id,
      stage,
      width,
      date,
      sun,
      times,
      seed: 31027,
      gen,
      ready,
      settled: Date.now() - start,
      shape: 'square',
      weather: 'clear',
      theme: 'city',
      revision:
        process.env.REVISION || execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
      ...stats,
      errors,
      shots: [],
    };
    const views = [
      [az, 30, size * 2.88, [0, id === 'jiufen' ? 0.085 : -size * 0.055, 0]],
      [az, 35, size * 1.22, [0, y, 0]],
      [az, 41, size * 0.44, [0, y, 0]],
    ];
    if (stage.startsWith('perf')) {
      report.benchmark = await benchmark(f, views[1]);
      console.log(report.benchmark);
      fs.writeFileSync(out + '/reports/' + stage + '-' + id + '.json', JSON.stringify(report, null, 2));
      await p.close();
      continue;
    }
    if (['film', 'horizon', 'daylight'].includes(stage)) {
      await film(f, report, views[1], out);
      if (errors.length) throw Error(errors.join('\n'));
      await p.close();
      continue;
    }
    const print = {
      xinyi: [1, 5],
      jiufen: [1, 3],
      tainan: [2, 3],
      chishang: [1, 2],
      harbor: [1, 2],
      lanyu: [1, 2],
    }[id];
    const variants = {
      prints: [print?.[1]],
      blind: [2, 3],
      solar: [0, 1, 2, 3, 4, 5],
      atmosphere: [2, 3, 4, 5],
      colors: ['original', 'impression', 'memory'],
      prior: ['white', 'card', 'warm'],
      craft: ['white', 'card', 'warm'],
      materials: ['white', 'card', 'warm', 'oak', 'tilt', 'moss'],
      weather: ['clear', 'cloudy', 'rain', 'afterrain', 'mist', 'snow'],
      life: [504, 912],
      proof: [2, 3, 4, 5],
      probe: [2],
    };
    const indices = variants[stage] || [2, 3, 4, 5, 0, 1];
    for (const [i, view] of views.entries()) {
      if (stage === 'prints' && i !== print[0]) continue;
      if (
        stage !== 'prints' &&
        variants[stage] &&
        i !== (['prior', 'craft', 'materials'].includes(stage) ? 0 : 1)
      )
        continue;
      await f.evaluate((view) => {
        const d = __diorama;
        d.setCamera(...view);
        d._dbg().camera.clearViewOffset();
      }, view);
      await f.evaluate(
        () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
      );
      const pictures = await f.evaluate(
        ({ indices, times, date, stage, i, view }) => {
          const d = __diorama,
            { renderer, key, camera } = d._dbg(),
            canvas = renderer.domElement;
          const pictures = [];
          for (const j of indices) {
            const minute = times[j] ?? (stage === 'weather' ? times[3] : 840);
            const start = performance.now();
            if (stage === 'baseline' || stage === 'probe') {
              // Art dial has no pre-dawn time. Use matching time on dayFilm.
              document.querySelector('#dayFilm').checked = true;
              d.setCityFrame(Math.round(minute * 0.8));
            } else {
              if (stage === 'prior' || stage === 'craft') d.setTime((minute / 60 - 6) / 15);
              else d.setSolar(date, minute);
              if (stage === 'colors') d.setPalette(j);
              if (stage === 'life') d.setCityFrame(j);
              if (stage === 'weather') d.setWeather(j);
              if (['prior', 'craft', 'materials'].includes(stage)) {
                d.setStyle(['oak', 'tilt'].includes(j) ? 'card' : j);
                if (j === 'oak') d.setStudio('oak', 'soft', 50);
                else d.setStudio('off', 'sun', 0);
                if (j === 'tilt') document.querySelector('[data-focus="tilt"]').click();
                else d.setDof(false);
                d.setCamera(...view);
              }
            }
            camera.clearViewOffset();
            d.renderSync();
            const data = canvas.toDataURL('image/jpeg', stage === 'prints' ? 0.98 : 0.95).split(',')[1];
            const ms = performance.now() - start;
            pictures.push({
              data,
              j,
              i,
              ms,
              cam: d.camera(),
              label: document.querySelector('#timeLabel').textContent,
              key: key.position.clone().sub(key.target.position).normalize().toArray(),
              life: d.life?.(),
              solar: d.solar?.(),
              strength: key.intensity,
              calls: renderer.info.render.calls,
              triangles: renderer.info.render.triangles,
              ...renderer.info.memory,
              heap: performance.memory.usedJSHeapSize,
            });
          }
          return pictures;
        },
        { indices, times, date, stage, i, view },
      );
      for (const { data, ...shot } of pictures) {
        fs.writeFileSync(
          out + '/' + stage + '/' + id + '-' + i + '-' + shot.j + '.jpg',
          Buffer.from(data, 'base64'),
        );
        report.shots.push(shot);
      }
      fs.writeFileSync(out + '/reports/' + stage + '-' + id + '.json', JSON.stringify(report, null, 2));
      console.log(
        id,
        i,
        Date.now() - start,
        pictures.map((x) => Math.round(x.ms)),
      );
    }
    if (errors.length) throw Error(errors.join('\n'));
  } catch (e) {
    process.exitCode = 1;
    console.error(e);
    await p.screenshot({ path: out + '/reports/' + id + '-error.png', timeout: 6000 }).catch(() => {});
  }
  await p.close();
}
await browser.close();
