import { solarAt } from '../../web/solar.js';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

// Sample the real WebGL scene. Frames are resumable per revision, size and step.
export async function film(f, report, view, out) {
  const { id, date, width, revision, sun } = report;
  const study = report.stage !== 'film';
  const day = id === 'harbor';
  const step = Number(process.env.STEP || 1),
    count = day ? 1152 : 192;
  if (![1, 2, 3, 4, 6, 8, 12].includes(step)) throw RangeError('STEP must divide 24');
  const dir =
    out +
    '/frames/' +
    (study ? report.stage + '-' : '') +
    id +
    '-' +
    revision.slice(0, 8) +
    '-' +
    width +
    '-' +
    step;
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(out + '/videos', { recursive: true });
  const path = (n) => dir + '/' + String(n).padStart(4, '0') + '.jpg';
  const start = Date.now();
  const [az, el, dist, target] = view;
  const minute =
    {
      xinyi: sun.noon + 158,
      jiufen: sun.blue,
      tainan: sun.golden - 48,
      lanyu: sun.noon - 125,
      chishang: sun.noon + 171,
    }[id] ?? 0;
  await f.evaluate(
    ({ date, minute, day, view }) => {
      const d = __diorama;
      d.setSolar(date, minute);
      d.setCamera(...view);
      d.setTraffic(false);
      document.querySelector('#dayFilm').checked = day;
      for (const k of ['seaMotion', 'coastMotion', 'pondMotion', 'autoRot']) {
        const box = document.getElementById(k);
        if (box?.checked) box.click();
      }
      document.getElementById('treeBreeze').checked = true;
      d.setCityFrame(day ? 0 : 396);
    },
    { date, minute, day, view },
  );
  await f.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );
  const total = count / step;
  const log = dir + '/samples.jsonl';
  const sampled = new Map();
  if (fs.existsSync(log)) {
    for (const line of fs.readFileSync(log, 'utf8').split('\n')) {
      if (line) {
        const row = JSON.parse(line);
        sampled.set(row.n, row);
      }
    }
  }
  for (let k = 0; k < total; k += 12) {
    const indices = Array.from({ length: Math.min(12, total - k) }, (_, i) => k + i).filter((n) => {
      if (study) {
        const { lon, lat } = report.center;
        const el = solarAt(lon, lat, date, n * step * 1.25).altitude;
        if (report.stage === 'daylight' ? el < 20 : el < -1.8 || el > 5.2) return false;
      }
      return !sampled.has(n) || !fs.existsSync(path(n));
    });
    if (!indices.length) continue;
    const res = await f.evaluate(
      ({ indices, step, az, el, dist, target, day, id }) => {
        const d = __diorama,
          { renderer, camera } = d._dbg();
        return indices.map((n) => {
          const frame = n * step;
          const t = frame / 192;
          if (!day) d.setCamera(az - 5 + 10 * t, el + 2 - 4 * t, dist * (1.08 - 0.14 * t), target);
          d.setCityFrame(day ? frame : (id === 'jiufen' ? 810 : 396) + frame);
          camera.clearViewOffset();
          d.renderSync();
          return {
            n,
            memory: { ...renderer.info.memory, heap: performance.memory.usedJSHeapSize },
            lights: d.solar(),
            life: d.life?.()?.visible,
            data: renderer.domElement.toDataURL('image/jpeg', 0.95).split(',')[1],
          };
        });
      },
      { indices, step, az, el, dist, target, day, id },
    );
    for (const { n, data, ...meta } of res) {
      const buf = Buffer.from(data, 'base64');
      fs.writeFileSync(path(n) + '.part', buf);
      fs.renameSync(path(n) + '.part', path(n));
      const sample = { n, ...meta, hash: createHash('sha256').update(buf).digest('hex') };
      fs.appendFileSync(log, JSON.stringify(sample) + '\n');
      sampled.set(n, sample);
    }
    console.log(id, k + res.length, total, Date.now() - start);
  }
  if (day && !study) {
    const checks = await f.evaluate(() => {
      const d = __diorama,
        { renderer } = d._dbg();
      const draws = [];
      for (const index of [0, 1151, 1152, 2303, 2304]) {
        d.setCityFrame(index);
        d.renderSync();
        draws.push({
          index,
          solar: d.solar(),
          clock: d.cityTime(),
          data: renderer.domElement.toDataURL('image/jpeg', 0.95).split(',')[1],
        });
      }
      return draws;
    });
    report.seam = checks.map(({ index, data, ...state }) => {
      const buf = Buffer.from(data, 'base64');
      fs.writeFileSync(out + '/videos/loop-' + index + '.jpg', buf);
      return { index, ...state, hash: createHash('sha256').update(buf).digest('hex') };
    });
  }
  Object.assign(report, { step, minute, view, samples: [...sampled.values()].sort((a, b) => a.n - b.n) });
  fs.writeFileSync(out + '/reports/' + report.stage + '-' + id + '.json', JSON.stringify(report, null, 2));
  if (study) return;
  execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-y',
    '-framerate',
    String(24 / step),
    '-i',
    dir + '/%04d.jpg',
    '-vf',
    'fps=24,format=yuv420p',
    '-c:v',
    'libx264',
    '-crf',
    '16',
    '-movflags',
    '+faststart',
    out + '/videos/' + id + '.mp4',
  ]);
}
