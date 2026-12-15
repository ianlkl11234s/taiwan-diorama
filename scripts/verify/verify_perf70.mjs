#!/usr/bin/env node
// P70 本機效能 QA。只連預覽站與其 /local-data，絕不對正式站或第三方做壓測。
//
// npm run preview -- --host 127.0.0.1 --port 4417
// node scripts/verify/verify_perf70.mjs http://127.0.0.1:4417 smoke
// PERF_LONG=1 PERF_RUNS=3 PERF_RANGE_ORIGIN=http://127.0.0.1:4385 PERF_RANGE_USERS=6 node scripts/verify/verify_perf70.mjs http://127.0.0.1:4417 final
//
// 預設是短 smoke（每個 profile 一個樣區、0.5 秒 renderer sample）。PERF_LONG=1
// 才跑所有樣區、換點、較長的 renderer sample；此工具不替產品設定 pass/fail 門檻。
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import sources from '../../web/data-sources.json' with { type: 'json' };

const [inputOrigin = 'http://127.0.0.1:4417', label = 'smoke'] = process.argv.slice(2);
const origin = new URL(inputOrigin).origin;
if (!['127.0.0.1','localhost','[::1]'].includes(new URL(origin).hostname)) throw Error('Use loopback only');
if (origin !== inputOrigin.replace(/\/$/, '')) throw Error('URL must be an origin, e.g. http://127.0.0.1:4417');
if (!/^[-\w]+$/.test(label)) throw Error('label must contain only letters, numbers, _ or -');
const long = process.env.PERF_LONG === '1';
const runs = Number.parseInt(process.env.PERF_RUNS || '1', 10);
const rangeUsers = Number.parseInt(process.env.PERF_RANGE_USERS || '4', 10);
const rangeOrigin = process.env.PERF_RANGE_ORIGIN ? new URL(process.env.PERF_RANGE_ORIGIN).origin : null;
if (!Number.isInteger(runs) || runs < 1 || runs > 5) throw Error('PERF_RUNS must be 1..5');
if (!Number.isInteger(rangeUsers) || rangeUsers < 1 || rangeUsers > 8) throw Error('PERF_RANGE_USERS must be 1..8');
if (rangeOrigin && !['127.0.0.1', 'localhost', '::1'].includes(new URL(rangeOrigin).hostname)) throw Error('PERF_RANGE_ORIGIN must be loopback');
const out = resolve('work/landscape/p70/perf', label);
const sites = [
  { id: 'xinyi', lon: 121.565, lat: 25.033, size: 1.6 },
  { id: 'qigu', lon: 120.099, lat: 23.117, size: 1.6 },
  { id: 'alishan', lon: 120.805, lat: 23.511, size: 1.6 },
];
const profiles = [
  { id: 'desktop', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, cpu: 1 },
  // CPU slowdown is a repeatable proxy, not proof of a particular physical handset/GPU.
  { id: 'low-end-proxy', viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, cpu: 4 },
];
const percentile = (values, p) => {
  const s = values.filter(Number.isFinite).sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.ceil(s.length * p) - 1)] : null;
};
const appURL = site => `${origin}/web/?lon=${site.lon}&lat=${site.lat}&size=${site.size}`;
const viewerReady = () => document.body.classList.contains('loaded') && document.querySelector('#viewer')?.contentWindow?.__diorama?.ready === true;

async function rangeProbe() {
  // Static PMTiles checks deliberately use only six small metadata/tile reads per virtual user.
  const files = ['buildings', 'osm', 'canopy', 'poi'].map(k => sources.files[k]).filter(Boolean);
  const probes = Array.from({ length: rangeUsers }, async (_, user) => {
    const started = performance.now(); let bytes = 0; let partial = 0;
    for (let i = 0; i < Math.min(6, files.length * 2); i++) {
      const file = files[(user + i) % files.length];
      const start = ((user * 4096 + i * 1024) % 65536);
      const response = await fetch(`${rangeOrigin}/local-data/${file}`, { redirect:'error', headers: { Range: `bytes=${start}-${start + 1023}` } });
      assert.equal(response.status, 206, `Range must be honoured: ${file}`);
      const body = await response.arrayBuffer();
      assert.equal(body.byteLength, 1024, `Range length mismatch: ${file}`);
      partial++; bytes += body.byteLength;
    }
    return { ms: +(performance.now() - started).toFixed(1), bytes, partial };
  });
  const result = await Promise.all(probes);
  return {
    scope: 'local static PMTiles only', origin: rangeOrigin, users: rangeUsers, requests: result.reduce((n, r) => n + r.partial, 0),
    bytes: result.reduce((n, r) => n + r.bytes, 0), p50_ms: percentile(result.map(r => r.ms), .5), p95_ms: percentile(result.map(r => r.ms), .95),
  };
}

async function collectPage(context, profile, site, run) {
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpu });
  const errors = [], failed = [];
  const tiles={responses:0,partial:0,bytes:0,cacheHits:0};
  page.on('response',res=>{
    if(!res.url().includes('.pmtiles'))return;
    tiles.responses++;
    if(res.status()===206)tiles.partial++;
    tiles.bytes+=Number(res.headers()['content-length'])||0;
    if(res.headers()['cf-cache-status']==='HIT')tiles.cacheHits++;
  });
  page.on('pageerror', error => errors.push(String(error.message || error).slice(0, 500)));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text().slice(0, 500)); });
  page.on('requestfailed', req => failed.push(`${req.failure()?.errorText || 'failed'} ${req.url()}`.slice(0, 500)));
  await page.addInitScript(() => {
    window.__p70 = { nav: performance.now(), long: [], paints: [] };
    try { new PerformanceObserver(l => window.__p70.long.push(...l.getEntries().map(e => ({ start: e.startTime, duration: e.duration })))).observe({ type: 'longtask', buffered: true }); } catch {}
    try { new PerformanceObserver(l => window.__p70.paints.push(...l.getEntries().map(e => ({ name: e.name, start: e.startTime })))).observe({ type: 'paint', buffered: true }); } catch {}
  });
  try {
    const t0 = performance.now();
    await page.goto(appURL(site), { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForFunction(viewerReady, null, { timeout: 90000 });
    // This is the earliest observable rendered frame after app reports loaded, not a pixel-diff claim.
    await page.waitForFunction(() => { const w = document.querySelector('#viewer')?.contentWindow; return w?.__diorama?.frames?.() > 0 && w.document.getElementById('c')?.width > 0; }, null, { timeout: 15000 });
    const firstFrameAt = performance.now() - t0;
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));

    const loaded = await page.evaluate(() => {
      const w = document.querySelector('#viewer').contentWindow;
      const p = Object.values(window.__dioramaPacks || {})[0];
      return { viewer: w.__diorama.perf ? true : false, model_ms: p?.meta?.timing_ms?.total ?? null,
        missing: p?.meta?.missing ?? [], farm_status: w.document.getElementById('farmStatus')?.textContent ?? '',
        packs: Object.keys(window.__dioramaPacks || {}).length };
    });
    // Extra landscape data may be lazy; wait only for the visible status to settle.
    await page.waitForFunction(() => !/讀取/.test(document.querySelector('#viewer')?.contentDocument?.getElementById('farmStatus')?.textContent || ''), null, { timeout: 30000 });
    const supplementAt = performance.now() - t0;
    await page.waitForFunction(()=>document.querySelector('#viewer').contentWindow.performance.getEntriesByName('lighting-warmup').length>0,null,{timeout:3500}).catch(()=>{});
    const measures=await page.evaluate(()=>{
      const w=document.querySelector('#viewer').contentWindow;
      return {warm:w.performance.getEntriesByName('lighting-warmup')[0]?.duration??null,
        farm:w.performance.getEntriesByName('farm-layer')[0]?.duration??null,
        status:w.document.getElementById('farmStatus').textContent};
    });
    // The viewer starts its 1050 ms fade only after the worker returns.
    if(measures.farm!=null) await page.waitForTimeout(1200);
    await page.screenshot({path:out+'/'+profile.id+'-'+site.id+'-'+run+'.png'});
    const perf = JSON.parse(await page.evaluate(async ({ sampleMs }) => {
      const w = document.querySelector('#viewer').contentWindow;
      return w.__diorama.perf({ orbitMs: sampleMs, sliderMs: Math.max(300, Math.round(sampleMs / 2)), dpr: 1 });
    }, { sampleMs: long ? 3000 : 500 }));
    const after = await page.evaluate(() => {
      const w = document.querySelector('#viewer').contentWindow;
      const gl = w.document.getElementById('c')?.getContext('webgl2');
      return { frames: w.__diorama.frames(), context_lost: gl?.isContextLost() ?? null, p70: window.__p70,
        resources: [...performance.getEntriesByType('resource'),...w.performance.getEntriesByType('resource')].filter(e => e.name.startsWith(location.origin)).map(e => ({
          name: new URL(e.name).pathname, transfer_size: e.transferSize, encoded_size: e.encodedBodySize, duration_ms: +e.duration.toFixed(1),
        })) };
    });
    const cache = after.resources.reduce((a, e) => {
      a.requests++; if (e.encoded_size > 0 && e.transfer_size === 0) a.memory_hits++;
      if (e.transfer_size === 300 && e.encoded_size > 0) a.possible_revalidations++;
      return a;
    }, { requests: 0, memory_hits: 0, possible_revalidations: 0 });
    return { profile: profile.id, site: site.id, run, url: page.url(), first_frame_ms: +firstFrameAt.toFixed(1),
      lighting_warmup_ms: measures.warm, farm_ms:measures.farm, farm_status:measures.status, supplement_settled_ms: +supplementAt.toFixed(1), loaded, perf, after, cache, tiles, errors, failed };
  } finally { await cdp.detach().catch(() => {}); await page.close(); }
}

async function switchCheck(context,profile) {
  // Reuse the generated places in the isolated profile via the real switcher.
  const page = await context.newPage();
  const samples = [];
  const session=await context.newCDPSession(page);
  await session.send('Emulation.setCPUThrottlingRate',{rate:profile.cpu});
  try {
    await page.goto(appURL(sites[0]), { waitUntil:'domcontentloaded' });
    await page.waitForFunction(viewerReady,null,{timeout:90000});
    await page.evaluate(()=>{window.released=0});
    for (const [index,site] of (long ? [...sites,sites[0]] : sites.slice(0,1)).entries()) {
      if(index){
        await page.click('#toSwitch');
        const selector='#shelf2 .shelf-item[title*="'+site.lat.toFixed(4)+'°N '+site.lon.toFixed(4)+'°E"]';
        await page.locator(selector).first().click({timeout:6000});
        await page.waitForFunction(({lon,lat})=>{
          const w=document.querySelector('#viewer').contentWindow;
          const key=new URLSearchParams(w.location.search).get('gen');
          const p=window.__dioramaPacks[key];
          return w.__diorama?.ready && p?.meta.center.lon===lon && p.meta.center.lat===lat && document.body.classList.contains('loaded');
        },site,{timeout:90000});
      }
      await session.send('HeapProfiler.collectGarbage');
      const point = await page.evaluate(() => {
        const w = document.querySelector('#viewer').contentWindow, d = w.__diorama._dbg();
        w.addEventListener('pagehide',()=>{if(d.renderer.getContext().isContextLost())window.released++},{once:true});
        return { released:window.released, heap_mb: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null,
          geometries: d.renderer.info.memory.geometries, textures: d.renderer.info.memory.textures,
          packs: Object.keys(window.__dioramaPacks || {}).length, frames: w.__diorama.frames() };
      });
      samples.push({ site: site.id, ...point });
    }
  } finally { await page.close(); }
  return { semantics: 'same page switcher after explicit JS GC; pagehide context loss and retained packs, not driver memory release', samples };
}

await mkdir(out, { recursive: true });
let browser;
const report = { schema: 1, label, origin, started_at: new Date().toISOString(), long, runs, profiles: [],
  limits: ['Headless Chrome renderer/GPU is host-dependent; GPU estimates are not device certification.', 'Low-end-proxy is 390x844 with CDP CPU x4; it does not emulate mobile GPU, RAM pressure, radio, or CDN.', 'Range check runs only when PERF_RANGE_ORIGIN names a loopback Vite dev server; it is intentionally capped at 8 users.'] };
try {
  const staticResponse = await fetch(`${origin}/web/viewer.html`);
  assert.equal(staticResponse.status, 200, `preview unavailable at ${origin}`);
  report.range = rangeOrigin ? await rangeProbe() : { skipped: true, reason: 'Set PERF_RANGE_ORIGIN to an isolated local Vite dev server exposing /local-data.' };
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
  report.chrome = browser.version();
  for (const profile of profiles) {
    const context = await browser.newContext({ viewport: profile.viewport, deviceScaleFactor: profile.deviceScaleFactor });
    const profileReport = { ...profile, samples: [] };
    const sampleSites = long ? sites : sites.slice(0, 1);
    for (const site of sampleSites) for (let run = 1; run <= runs; run++) profileReport.samples.push(await collectPage(context, profile, site, run));
    console.log(profile.id,'samples',profileReport.samples.length);
    await writeFile(out+'/'+profile.id+'.json',JSON.stringify(profileReport));
    profileReport.switches = await switchCheck(context,profile);
    report.profiles.push(profileReport);
    await context.close();
  }
  report.finished_at = new Date().toISOString();
  await writeFile(`${out}/report.json`, JSON.stringify(report, null, 2) + '\n');
  const summary = report.profiles.flatMap(p => p.samples.map(s => ({ profile: p.id, site: s.site, run: s.run,
    first_frame_ms: s.first_frame_ms, lighting_ms:s.lighting_warmup_ms, farm_ms:s.farm_ms, supplement_settled_ms: s.supplement_settled_ms,
    orbit_fps: s.perf.orbit.fps_avg, orbit_p99_ms: s.perf.orbit.ms_p99, gpu_ms: s.perf.orbit.gpu_ms_per_frame,
    long_tasks: s.after.p70.long.length, cache_memory_hits: s.cache.memory_hits, gpu_est_mb: s.perf.gpu_mem_est_mb.total, errors: s.errors.length, failed: s.failed.length })));
  await writeFile(`${out}/summary.json`, JSON.stringify({ range: report.range, samples: summary, limits: report.limits }, null, 2) + '\n');
  console.table(summary);
  console.log(`P70 report: ${out}/report.json`);
} catch (error) {
  report.error = String(error?.stack || error);
  await writeFile(`${out}/failed.json`, JSON.stringify(report, null, 2) + '\n');
  throw error;
} finally { await browser?.close(); }
