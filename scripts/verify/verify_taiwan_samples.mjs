#!/usr/bin/env node
/**
 * P23 全臺固定樣區巡檢：讀與瀏覽器生成器相同的 z14 PMTiles，檢查資料可讀性、
 * 向量幾何與基本效能。預設只輸出 JSON，不寫檔；--report 才寫入指定路徑。
 *
 * 用法：
 *   node scripts/verify/verify_taiwan_samples.mjs --models http://127.0.0.1:4416
 *   node scripts/verify/verify_taiwan_samples.mjs --dry-run
 *   node scripts/verify/verify_taiwan_samples.mjs --site xinyi --site magong
 *   node scripts/verify/verify_taiwan_samples.mjs --limit 3 --report /tmp/p23.json
 *   node scripts/verify/verify_taiwan_samples.mjs --base http://127.0.0.1:4402/local-data/
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { PMTiles } from 'pmtiles';
import { VectorTile } from '@mapbox/vector-tile';
import Pbf from 'pbf';
import sourceConfig from '../../web/data-sources.json' with { type: 'json' };

// 都市、田園、山地、海岸與離島；座標是固定巡檢錨點，非任意成功樣本。
// 第六欄是保留組（holdout）或調參組（calibration）；保留組不得拿來反覆調參。
export const SITES = [
  ['xinyi', '臺北信義', 'city', 121.565, 25.033, 'calibration'], ['banqiao', '新北板橋', 'city', 121.462, 25.011, 'holdout'],
  ['taichung', '臺中舊城', 'city', 120.681, 24.143, 'holdout'], ['tainan', '臺南中西', 'city', 120.202, 22.995, 'holdout'],
  ['kaohsiung_harbor', '高雄港', 'coast', 120.285, 22.614, 'calibration'], ['hualien_coast', '花蓮市海岸',  'coast', 121.615, 23.988, 'holdout'],
  ['qigu', '臺南七股養殖區', 'rural', 120.099, 23.117, 'calibration'], ['budai', '嘉義布袋養殖區', 'rural', 120.167, 23.392, 'calibration'],
  ['annan', '臺南安南魚塭', 'rural', 120.12068, 23.0231, 'calibration'], ['chishang', '臺東池上', 'rural', 121.213, 23.111, 'calibration'],
  ['yilan_rice', '宜蘭冬山田園', 'rural', 121.790, 24.635, 'calibration'], ['yunlin_rice', '雲林虎尾田園', 'rural', 120.431, 23.708, 'holdout'],
  ['alishan', '阿里山山地', 'mountain', 120.806, 23.509, 'calibration'], ['sun_moon_lake', '日月潭山區', 'mountain', 120.865, 23.865, 'holdout'],
  ['magong', '澎湖馬公', 'island', 119.567, 23.566, 'calibration'], ['jincheng', '金門金城', 'island', 118.319, 24.433, 'holdout'],
  ['nangan', '馬祖南竿', 'island', 119.949, 26.151, 'holdout'], ['fulong','福隆海水浴場','coast',121.944556,25.022306, 'calibration'],
  ['dongshi','東勢果園','rural',120.813,24.263, 'calibration'], ['yujing','玉井果園','rural',120.4538,23.1193, 'calibration'],
  ['pinglin','坪林茶園','mountain',121.70466,24.9055, 'calibration'], ['solar','光電園區','rural',120.352317,22.89338, 'calibration'],
  ['tamsui','淡水紅樹林','coast',121.416449,25.16688, 'calibration'], ['anping','安平碼頭','coast',120.16342,22.96822, 'calibration'],
  ['songshan','松山機場','city',121.551,25.069, 'calibration'], ['green_island', '綠島', 'island', 121.492, 22.667, 'calibration'],
  ['keelung', '基隆港', 'coast', 121.744, 25.153, 'holdout'], ['sanchong', '新北三重', 'city', 121.484, 25.061, 'holdout'],
  ['taoyuan_airport', '桃園機場', 'city', 121.232, 25.079, 'holdout'], ['hsinchu_science', '新竹科學園區', 'city', 121.006, 24.780, 'holdout'],
  ['miaoli_hills', '苗栗丘陵', 'mountain', 120.822, 24.565, 'holdout'], ['wuci_harbor', '梧棲港', 'coast', 120.515, 24.269, 'holdout'],
  ['dadu_estuary', '大肚溪口', 'coast', 120.536, 24.243, 'holdout'], ['lugu', '鹿谷茶園', 'mountain', 120.752, 23.747, 'holdout'],
  ['hehuanshan', '合歡山', 'mountain', 121.274, 24.143, 'holdout'], ['zengwen_estuary', '曾文溪口', 'coast', 120.110, 23.065, 'calibration'],
  ['taijiang_wetland', '台江濕地', 'coast', 120.123, 23.041, 'calibration'], ['kaohsiung_urban', '高雄亞洲新灣區', 'city', 120.302, 22.610, 'holdout'],
  ['maolin', '茂林山地', 'mountain', 120.663, 22.890, 'holdout'], ['taitung_city', '臺東市', 'city', 121.145, 22.755, 'holdout'],
  ['sanxiantai', '三仙台', 'coast', 121.410, 23.126, 'holdout'], ['xiaoliuqiu', '小琉球', 'island', 120.370, 22.339, 'holdout'],
  ['penghu_bay', '澎湖觀音亭灣', 'island', 119.565, 23.571, 'holdout'], ['guishan_island', '龜山島', 'island', 121.950, 24.842, 'calibration'],
  ['hualien_valley', '花東縱谷瑞穗', 'rural', 121.377, 23.496, 'holdout'], ['chiayi_plain', '嘉義朴子農田', 'rural', 120.246, 23.465, 'holdout'],
  ['puli', '埔里盆地', 'rural', 120.964, 23.964, 'holdout'], ['kenting', '墾丁海岸', 'coast', 120.747, 21.946, 'holdout'],
  ['taipei_basin', '臺北大稻埕', 'city', 121.510, 25.055, 'holdout'], ['taiping_mountain', '太平山', 'mountain', 121.529, 24.497, 'holdout'],
  ['kinmen_farmland', '金門金沙農地', 'rural', 118.411, 24.488, 'holdout'],
  ['kouhu','雲林口湖','rural',120.161,23.567,'calibration'],
  ['dongshi_pond','嘉義東石','rural',120.160,23.468,'calibration'],
  ['beimen','臺南北門','rural',120.126,23.258,'calibration'],
  ['fangyuan','彰化芳苑','rural',120.320,23.926,'holdout'],
  ['yongan','高雄永安','rural',120.220,22.820,'calibration'],
  ['linbian','屏東林邊','rural',120.505,22.423,'calibration'],
  ['jiadong','屏東佳冬','rural',120.546,22.417,'holdout'],
  ['xuejia','臺南學甲','rural',120.158,23.239,'holdout'],
  ['sihu','雲林四湖','rural',120.165,23.636,'holdout'],
  // P76 independent locations. Keep prior site order and crop variants intact.
  ['dajiashore76','臺中大安海岸','coast',120.574,24.36,'holdout'],
  ['donggang76','東港沿海','coast',120.451,22.459,'holdout'],
  ['eluanbi76','鵝鑾鼻','coast',120.853,21.908,'holdout'],
  ['yonganport76','桃園永安漁港','coast',121.014,24.988,'holdout'],
];

// Sentinel 僅在參考檔案實際存在時才計分；這份名單只描述可嘗試取得的獨立資料，並非成功宣告。
export const SENTINEL_CANDIDATES = new Set(['fulong','anping','annan','budai','qigu','kaohsiung_harbor','tamsui','magong',
  'guishan_island','xiaoliuqiu','penghu_bay','wuci_harbor','zengwen_estuary','dadu_estuary','taijiang_wetland',
  'kouhu','dongshi_pond','beimen','fangyuan','yongan','linbian','jiadong','xuejia','sihu','dajiashore76','donggang76','eluanbi76','yonganport76']);

const VECTOR = { buildings: ['buildings'], osm: ['roads', 'landuse', 'water'] };
const Z = 14;
const usage = `P23 fixed Taiwan sample verifier\n\nOptions:\n  --site <id>       repeatable; choose from --list\n  --limit <n>       inspect the first n fixed samples\n  --multi-scale      add small circles and large squares for each chosen site\n  --models <url>    run Chrome model checks against a local site instead of tile checks\n  --base <url>      replace data-sources.json base URL\n  --timeout <ms>    per HTTP range request (default 15000)\n  --report <path>   write JSON report (stdout is always emitted)\n  --dry-run         validate sample coverage/options without network I/O\n  --list            print fixed samples\n  --help            show this text`;

function parseArgs(args) {
  const out = { sites: [], timeout: 15000, dryRun: false };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--site') out.sites.push(args[++i]);
    else if (a === '--limit') out.limit = Number(args[++i]);
    else if (a === '--models') out.models = args[++i];
    else if (a === '--base') out.base = args[++i];
    else if (a === '--timeout') out.timeout = Number(args[++i]);
    else if (a === '--report') out.report = args[++i];
    else if (a === '--multi-scale') out.multiScale = true;
    else if (a === '--dry-run') out.dryRun = true;
    else if (a === '--list' || a === '--help') out[a.slice(2)] = true;
    else throw new Error(`未知參數：${a}`);
  }
  if (!Number.isFinite(out.timeout) || out.timeout <= 0) throw new Error('--timeout 必須是正毫秒數');
  if (out.limit !== undefined && (!Number.isInteger(out.limit) || out.limit <= 0)) throw new Error('--limit 必須是正整數');
  return out;
}

const lonToX = lon => Math.floor(((lon + 180) / 360) * 2 ** Z);
const latToY = lat => Math.floor(((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2) * 2 ** Z);
function tilesFor(lon, lat) {
  // 以錨點及其東南相鄰圖磚檢查接縫；不把框外的空白需求偽造成缺圖。
  const x = lonToX(lon), y = latToY(lat);
  return [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]];
}
function positions(geometry, visit) {
  if (!geometry) return;
  const walk = value => {
    if (!Array.isArray(value)) return;
    if (typeof value[0] === 'number') { visit(value); return; }
    for (const child of value) walk(child);
  };
  walk(geometry.coordinates);
}
function ringIssues(geometry) {
  if (!geometry || !['Polygon', 'MultiPolygon'].includes(geometry.type)) return 0;
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  let bad = 0;
  for (const polygon of polygons) for (const ring of polygon) {
    const distinct = new Set(ring.map(p => `${p[0]},${p[1]}`)).size;
    const closed = ring.length > 3 && ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1];
    // 三角形有三個不同頂點，加上封閉點才是四筆座標。
    const [x,y] = ring[0] || [];
    let area2 = 0;
    for (let i=1; i<ring.length; i++) {
      area2 += (ring[i-1][0]-x)*(ring[i][1]-y) - (ring[i][0]-x)*(ring[i-1][1]-y);
    }
    if (!closed || distinct < 3 || Math.abs(area2) < 1e-18) bad++;
  }
  return bad;
}
function auditFeature(feature, stats) {
  stats.features++;
  let finite = true;
  positions(feature.geometry, p => { if (!Number.isFinite(p[0]) || !Number.isFinite(p[1])) finite = false; });
  if (!finite) stats.nonfinite_positions++;
  stats.invalid_rings += ringIssues(feature.geometry);
  const h = feature.properties?.h;
  if (h !== undefined && (!Number.isFinite(Number(h)) || Number(h) < 0 || Number(h) > 2000)) stats.invalid_heights++;
}
function sourceUrl(base, file) { return new URL(file, base.endsWith('/') ? base : `${base}/`).href; }
function makeSource(url, timeout, traffic) {
  return {
    getKey: () => url,
    async getBytes(offset, length) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeout);
      const t0 = performance.now();
      traffic.attempts++;
      try {
        const response = await fetch(url, { headers: { Range: `bytes=${offset}-${offset + length - 1}` }, signal: controller.signal });
        const bytes = await response.arrayBuffer();
        traffic.requests++;
        traffic.bytes += bytes.byteLength;
        traffic.ms += performance.now() - t0;
        if (response.status !== 206 || bytes.byteLength !== length) {
          throw new Error(`Range ${response.status}，預期 ${length} bytes、取得 ${bytes.byteLength}`);
        }
        return { data: bytes };
      } finally { clearTimeout(timer); }
    },
  };
}
async function inspectVector(pm, key, x, y, sample) {
  const tile = await pm.getZxy(Z, x, y);
  if (!tile?.data) { sample.layers[key].missing_tiles++; return; }
  sample.layers[key].tiles++;
  const vt = new VectorTile(new Pbf(new Uint8Array(tile.data)));
  for (const name of VECTOR[key]) {
    const layer = vt.layers[name];
    if (!layer) { sample.layers[key].missing_layers.push(name); continue; }
    for (let i = 0; i < layer.length; i++) auditFeature(layer.feature(i).toGeoJSON(x, y, Z), sample.layers[key]);
  }
}
async function inspectCanopy(pm, x, y, sample) {
  const tile = await pm.getZxy(Z, x, y);
  if (!tile?.data) { sample.layers.canopy.missing_tiles++; return; }
  sample.layers.canopy.tiles++;
  const d = new Uint8Array(tile.data);
  if (d.length < 24 || d[0] !== 0x89 || d[1] !== 0x50 || d[2] !== 0x4e || d[3] !== 0x47) sample.layers.canopy.invalid_tiles++;
}
function emptyLayer() { return { tiles: 0, missing_tiles: 0, missing_layers: [], features: 0, nonfinite_positions: 0, invalid_rings: 0, invalid_heights: 0 }; }
function sampleStatus(sample) {
  const b = sample.layers.buildings, o = sample.layers.osm, c = sample.layers.canopy;
  const issues = [b.nonfinite_positions, b.invalid_rings, b.invalid_heights, o.nonfinite_positions, o.invalid_rings, c.invalid_tiles].reduce((a, n) => a + n, 0);
  // 建物／樹冠可稀疏；OSM 四片皆無才標示可疑的覆蓋缺口，而非杜撰「缺圖」。
  // 連線或 Range 失敗時不能推論該地真的沒有 OSM 覆蓋。
  const coverage_gap = !sample.errors.some(e => e.key === 'osm') && o.tiles === 0;
  return { ok: issues === 0 && !coverage_gap, issues, coverage_gap };
}
function variantsFor(site, index) {
  const base = { id: 'square-1.6', size: 1.6, shape: 'square' };
  if(site.multiScale)return [base,{id:'circle-1.0',size:1,shape:'circle'},{id:'square-2.4',size:2.4,shape:'square'}];
  const extra = [{ id: 'circle-1.0', size: 1.0, shape: 'circle' }, { id: 'circle-2.4', size: 2.4, shape: 'circle' }, { id: 'polygon-1.6', size: 1.6, shape: 'polygon' }][index % 3];
  return [base, ...(index % 5 === 0 ? [extra] : [])];
}
function shapeHash(site, variant) {
  if (variant.shape === 'circle') return '#shape=circle';
  if (variant.shape !== 'polygon') return '';
  const dLon = variant.size * 500 / (111320 * Math.cos(site.lat * Math.PI / 180));
  const dLat = variant.size * 500 / 110574;
  const ring = [[site.lon-dLon,site.lat-dLat*.7],[site.lon+dLon*.85,site.lat-dLat],[site.lon+dLon,site.lat+dLat*.55],[site.lon-dLon*.55,site.lat+dLat]];
  return '#shape=polygon&ring='+encodeURIComponent(JSON.stringify(ring));
}
function validateSelection(selected) {
  const kinds = new Set(selected.map(s => s[2]));
  if (selected.length >= 10 && !['city', 'rural', 'mountain', 'coast', 'island'].every(k => kinds.has(k))) {
    throw new Error('完整巡檢必須覆蓋城市、田園、山地、海岸與離島');
  }
}

// COVER_RUN=<新目錄> COVER_VIEWS=1 同時保存每處方框的日間斜視及北向俯視。
// 同一批選區另跑實際瀏覽器生成，與原始圖磚的檢查分開計時和報告。
async function inspectModels(plan, url) {
  const run=process.env.COVER_RUN;
  if(run && (!/^[\w-]+$/.test(run) || run==='patrol60')) throw Error('Use a new run name');
  const out='work/landscape/satellite/'+run;
  if(run) await mkdir(out,{recursive:true});
  const { chromium } = await import('playwright');
  const headless = process.env.DIORAMA_HEADED !== '1';
  const browser = await chromium.launch({channel:'chrome',headless});
  const samples = [];
  try {
    for (const [index, site] of plan.entries()) for (const variant of variantsFor(site,index)) {
      const page = await browser.newPage({viewport:{width:1280,height:800}});
      const errors = [];
      const sample = {id:site.id, cohort:site.cohort, variant:variant.id, errors};
      samples.push(sample);
      page.on('pageerror', e => errors.push(e.message));
      page.on('console', m => {
        if (m.type()==='error' && /WebGL|shader/i.test(m.text())) errors.push(m.text().slice(0,300));
      });
      try {
        await page.addInitScript(() => {
          if (window !== top) return;
          window.previewTimes = {};
          const observer = new MutationObserver(() => {
            const p = document.getElementById('proof');
            for (const step of ['land','detail']) {
              if (p?.classList.contains(step)) window.previewTimes[step] ??= Math.round(performance.now());
            }
            if (document.body?.classList.contains('loaded')) observer.disconnect();
          });
          observer.observe(document,{subtree:true,attributes:true,attributeFilter:['class']});
        });
        const start = performance.now();
        await page.goto(new URL('/web/?lon='+site.lon+'&lat='+site.lat+'&size='+variant.size,url).href+shapeHash(site,variant),{waitUntil:'domcontentloaded'});
        await page.waitForFunction(() => document.body.classList.contains('loaded') &&
          document.querySelector('#viewer').contentWindow.__diorama?.ready,null,{timeout:45000});
        sample.ready_ms = Math.round(performance.now()-start);
        await page.waitForFunction(() => {
          const doc = document.querySelector('#viewer').contentDocument;
          return !doc.getElementById('farmChk').checked || !doc.getElementById('farmStatus').textContent.includes('讀取');
        },null,{timeout:20000});
        Object.assign(sample, await page.evaluate(() => {
          const win = document.querySelector('#viewer').contentWindow;
          const doc = win.document, farm = doc.getElementById('farmStatus').textContent;
          const pack = Object.values(window.__dioramaPacks)[0];
          if (!pack) throw Error('Expected a generated model');
          const {buildings,trees,height,water,meta} = pack;
          const features=pack.landscape || [];
          const landscape=win.__diorama.landscape();
          const kinds=[...new Set(features.map(f=>f.kind))];
          const invalidLandscape=features.some(f=>(f.rings?.flat() || f.pts || [f.point]).some(
            p=>!p || !p.every(v=>Number.isFinite(v) && Math.abs(v)<=meta.size_m/2+.1)));
          const bad = a => !new Float32Array(a).every(Number.isFinite);
          const invalid = buildings.filter(b => !Number.isFinite(b.h) || b.h<=0 ||
            !b.rings[0]?.length || b.rings.some(r => r.length<3 || r.some(p => !p.every(Number.isFinite)))).length;
          const gl = doc.getElementById('c').getContext('webgl2');
          const info = gl?.getExtension('WEBGL_debug_renderer_info');
          const renderer = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown';
          const fieldMatch=farm.match(/田區 (\d+) 筆/);
          const invalidRoads=pack.roads.filter(r=>!r.pts?.length || r.pts.some(p=>!p.every(Number.isFinite))).length;
          return {shape:meta.clip?.kind||'square',size_m:meta.size_m,invalidRoads,renderer,landscape,kinds,invalidLandscape,satellite:meta.satellite,shoreBySatellite:meta.sea?.satellite_shore_cells,shoreCells:meta.sea?.coastline_estimated_cells,
            preview:window.previewTimes,scene:doc.getElementById('sceneLabel').textContent, farm, missing:meta.missing,
            buildings:buildings.length, trees:trees.byteLength/12, water:water.length,
            diagnostics: {basis:'generated counts only',water:water.length,
              fields:fieldMatch ? Number(fieldMatch[1]) : null,
              treePoints:trees.byteLength/12,buildings:buildings.length,roads:pack.roads.length},
            invalid, invalidGrid:bad(height)||bad(trees), contextLost:!gl || gl.isContextLost(),
            frames:win.__diorama.frames(), model_ms:meta.timing_ms.total};
        }));
        if (sample.shape!==variant.shape || sample.size_m!==Math.round(variant.size*1000)) errors.push('選框不符');
        if (sample.invalidRoads) errors.push('道路座標異常');
        if (variant.shape!=='square') {
          await page.evaluate(()=>document.querySelector('#viewer').contentWindow.__diorama.setCamera(142,45,2.1,[0,0,0]));
          await page.waitForFunction(n=>document.querySelector('#viewer').contentWindow.__diorama.frames()>n,sample.frames,{timeout:5000});
        }
        if (!sample.satellite?.valid) errors.push('無衛星分類可對照');
        const {agriculture,shore,details}=sample.landscape;
        if (sample.invalidLandscape || sample.missing.some(x=>x.includes('地景'))) errors.push('地景資料缺漏或越界');
        const checks={
          fulong:sample.shoreCells>0 && shore?.umbrellas>0 && sample.kinds.includes('station'),
          dongshi:agriculture?.trees>0, yujing:agriculture?.trees>0, pinglin:agriculture?.tea>0,
          solar:details?.panels>0,tamsui:details?.mangroves>0,anping:shore?.structureSurfaces>0,
          songshan:sample.kinds.includes('runway')
        };
        if (variant.id==='square-1.6' && site.id in checks && !checks[site.id]) errors.push('缺少樣區代表地景');
        if (!sample.preview.land || !(sample.preview.detail>=sample.preview.land)) errors.push('生成預覽階段未出現');
        if (sample.invalid || sample.invalidGrid || sample.contextLost || !sample.frames) errors.push('模型幾何或渲染異常');
        if (/未完整|未載入/.test(sample.farm)) errors.push('田園圖資不完整');
        if(run && variant.id==='square-1.6' && !errors.length){
          if(process.env.COVER_VIEWS==='1'){
            const frame=await (await page.$('#viewer')).contentFrame();
            await page.addStyleTag({content:'body > :not(#viewer){visibility:hidden!important}'});
            await frame.addStyleTag({content:'.ui{display:none!important}'});
            await frame.evaluate(()=>{__ui.setStage(1);__diorama.clean()});
            for(const [suffix,az,el,zoom] of [['-full',142,45,4.4],['',180,89.9,3.5]]){
              const frames=await frame.evaluate(([a,e,z])=>{
                __diorama.setCamera(a,e,z,[0,0,0]);
                return __diorama.frames();
              },[az,el,zoom]);
              await frame.waitForFunction(n=>__diorama.frames()>n,frames,{timeout:5000});
              await page.waitForTimeout(650);
              const image=await page.screenshot({clip:{x:240,y:0,width:800,height:800}});
              await writeFile(out+'/'+site.id+suffix+'.png',image,{flag:'wx'});
            }
          }
          const masks=await page.evaluate(()=>{
            const w=document.querySelector('#viewer').contentWindow,p=Object.values(window.__dioramaPacks)[0];
            return {mask:w.__diorama.surfaceMask(),base:w.__diorama.surfaceMask(160,true),
              ref:Array.from(p.cover.cells),n:p.cover.n,center:p.meta.center};
          });
          await writeFile(out+'/'+site.id+'.json',JSON.stringify({...masks,agriculture:agriculture||{},audit:sample.satellite,
            status:sample.farm,trees:sample.trees,modelMs:sample.model_ms,diagnostics:sample.diagnostics}),{flag:'wx'});
        }
      } catch (err) { errors.push(err.message); }
      finally { await page.close(); }
      console.error(site.id,variant.id,sample.ready_ms,errors.length);
    }
  } finally { await browser.close(); }
  return {browser:{headless,version:browser.version()},samples,summary:{sites:plan.length,runs:samples.length,holdout_sites:plan.filter(s=>s.cohort==='holdout').length,failed:samples.filter(s=>s.errors.length).length}};
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) return console.log(usage);
  if (opts.list) return console.log(JSON.stringify(SITES.map(([id, label, kind, lon, lat, cohort]) => ({ id, label, kind, lon, lat, cohort, sentinel_candidate:SENTINEL_CANDIDATES.has(id) })), null, 2));
  let selected = opts.sites.length ? SITES.filter(s => opts.sites.includes(s[0])) : SITES;
  const unknown = opts.sites.filter(id => !SITES.some(s => s[0] === id));
  if (unknown.length) throw new Error(`未知樣區：${unknown.join(', ')}`);
  if (opts.limit) selected = selected.slice(0, opts.limit);
  if (!opts.sites.length && !opts.limit) validateSelection(selected);
  const plan = selected.map(([id, label, kind, lon, lat, cohort]) => ({ id, label, kind, lon, lat, cohort, multiScale:!!opts.multiScale, sentinel_candidate:SENTINEL_CANDIDATES.has(id), tiles: tilesFor(lon, lat) }));
  if (opts.dryRun) return console.log(JSON.stringify({ status: 'dry-run', samples: plan.map((s,i)=>({...s,variants:variantsFor(s,i)})), coverage: [...new Set(selected.map(s => s[2]))], cohorts:{calibration:selected.filter(s=>s[5]==='calibration').length,holdout:selected.filter(s=>s[5]==='holdout').length} }, null, 2));

  if (opts.models) {
    const report = await inspectModels(plan,opts.models);
    const json = JSON.stringify(report,null,2);
    if (opts.report) await writeFile(resolve(opts.report),json+'\n');
    if (report.summary.failed) process.exitCode = 1;
    return console.log(json);
  }

  const base = opts.base || sourceConfig.base;
  const traffic = { attempts: 0, requests: 0, bytes: 0, ms: 0 };
  const pm = Object.fromEntries(['buildings', 'osm', 'canopy'].map(key => [key, new PMTiles(makeSource(sourceUrl(base, sourceConfig.files[key]), opts.timeout, traffic))]));
  const started = performance.now();
  const samples = [];
  for (const [id, label, kind, lon, lat, cohort] of selected) {
    const t0 = performance.now();
    const sample = { id, label, kind, cohort, lon, lat, z: Z, layers: { buildings: emptyLayer(), osm: emptyLayer(), canopy: { tiles: 0, missing_tiles: 0, invalid_tiles: 0 } }, errors: [] };
    for (const [x, y] of tilesFor(lon, lat)) for (const key of ['buildings', 'osm', 'canopy']) {
      try { await (key === 'canopy' ? inspectCanopy(pm[key], x, y, sample) : inspectVector(pm[key], key, x, y, sample)); }
      catch (error) { sample.errors.push({ key, tile: `${Z}/${x}/${y}`, message: String(error.message || error) }); }
    }
    sample.elapsed_ms = Math.round(performance.now() - t0);
    sample.status = sampleStatus(sample);
    if (sample.errors.length) sample.status.ok = false;
    samples.push(sample);
  }
  const report = {
    checked_at: new Date().toISOString(), base, z: Z, samples,
    summary: {
      sites: samples.length, failed: samples.filter(s => !s.status.ok).length,
      elapsed_ms: Math.round(performance.now() - started), range_attempts: traffic.attempts, range_requests: traffic.requests,
      range_bytes: traffic.bytes, mean_range_ms: traffic.requests ? Math.round(traffic.ms / traffic.requests) : 0,
      slow_sites: samples.filter(s => s.elapsed_ms > 4000).map(s => ({ id: s.id, elapsed_ms: s.elapsed_ms })),
    },
    semantics: { missing_tile: 'PMTiles 在此圖磚座標沒有資料；建物與樹冠是稀疏圖層，非自動失敗', coverage_gap: '四張樣區 OSM 圖磚全無資料，屬可疑覆蓋缺口', performance: 'slow_sites 閾值為單一樣區順序讀取超過 4000 ms；僅供回歸比較' },
  };
  const json = JSON.stringify(report, null, 2);
  if (opts.report) await writeFile(resolve(opts.report), `${json}\n`);
  console.log(json);
  if (report.summary.failed) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) main().catch(error => { console.error(`verify_taiwan_samples: ${error.message || error}`); process.exitCode = 2; });
