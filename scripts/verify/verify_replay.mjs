// 資料回放：風向是來向、向量先內插、跨正北不繞圈、缺值不補零、範圍外不給數、過期會提示、遲到的回應不覆蓋新地點。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkSlice, windAt, windToUV, uvToWind, sceneVector, solar, sunTimes, worldState, describe, createReplay, clockHours, compass, covers, KINDS } from '../../web/replay.js';
const read = (f) => JSON.parse(readFileSync(new URL(`../../web/world/${f}.json`, import.meta.url)));
const near = (a, b, e, m) => assert(Math.abs(a - b) <= e, `${m ?? ''} ${a} ≠ ${b}`);
const at = (t) => Date.parse(t + '+08:00');
// 明標合成的測試資料：不進網站，只驗證換算。
const synth = (samples, more = {}) => checkSlice({ schema: 'somewhere-world/1', source_id: 'synthetic-wind', title: '合成風向測試', attribution: '合成資料', license: 'CC0', kind: 'artistic', timezone: 'Asia/Taipei', resolution: '單點', units: { speed: 'm/s' }, missing: 'null', quality: '合成，非真實天氣', version: 't1', valid_for_min: 30, max_gap_min: 180, place: { name: '測', lon: 121.5, lat: 25, radius_km: 10 }, samples, ...more });
const here = { lon: 121.5, lat: 25 }, S = (t, from_deg, speed) => ({ valid_at: `2026-01-05T${t}:00+08:00`, from_deg, speed });

// 北風往南吹：場景 +Z；東風往西吹：場景 −X。
for (const [from, u, v, scene] of [[0, 0, -1, [0, 1]], [90, -1, 0, [-1, 0]], [180, 0, 1, [0, -1]], [270, 1, 0, [1, 0]]]) { const w = windToUV(1, from); near(w[0], u, 1e-9); near(w[1], v, 1e-9); const s = sceneVector(...w); near(s[0], scene[0], 1e-9); near(s[1], scene[1], 1e-9); near(uvToWind(...w).from % 360, from, 1e-6); near(uvToWind(...w).to, (from + 180) % 360, 1e-6); }
let w = windAt(synth([S('10:00', 359, 5), S('11:00', 1, 5)]), here, at('2026-01-05T10:30')); assert.equal(w.status, 'interpolated'); assert(w.from < 0.01 || w.from > 359.99, `crosses north: ${w.from}`); near(w.speed, 5, 0.01);
w = windAt(synth([S('10:00', 0, 0), S('11:00', 90, 4)]), here, at('2026-01-05T10:00')); assert.equal(w.speed, 0); assert.equal(w.from, null); assert.equal(compass(w.from), '靜風');
w = windAt(synth([S('10:00', null, null), S('11:00', 90, 4)]), here, at('2026-01-05T10:00')); assert.equal(w.status, 'missing'); assert.equal(w.u, undefined, 'missing is not zero');
const night = synth([{ valid_at: '2026-01-05T23:30:00+08:00', from_deg: 40, speed: 6 }, { valid_at: '2026-01-06T00:30:00+08:00', from_deg: 60, speed: 6 }]);
w = windAt(night, here, at('2026-01-06T00:00')); assert.equal(w.status, 'interpolated'); near(w.from, 50, 0.1, 'across midnight');
assert.equal(windAt(night, { lon: 120.2, lat: 23 }, at('2026-01-06T00:00')).status, 'outside');
w = windAt(night, here, at('2026-01-06T09:00')); assert.equal(w.status, 'expired'); near(w.from, 60, 0.1); assert.equal(windAt(night, here, at('2026-01-05T08:00')).status, 'missing', 'nothing before the first record');
for (const bad of [{ kind: '即時' }, { license: '' }, { samples: undefined }, { place: undefined }, { kind: 'forecast' }]) assert.throws(() => synth([S('10:00', 0, 1)], bad), undefined, JSON.stringify(bad));
assert.throws(() => synth([S('11:00', 0, 1), S('10:00', 0, 1)]), /依序/);

// 太陽：臺北 2026-10-01 日出約 05:46、日落約 17:41；夏至正午接近天頂。
const T = sunTimes('2026-10-01', 121.5149, 25.0377), hm = (ms) => ((ms + 8 * 3600000) % 86400000) / 3600000;
near(hm(T.rise), 5 + 46 / 60, 0.04, 'sunrise'); near(hm(T.set), 17 + 41 / 60, 0.05, 'sunset');
let top = 0; for (let m = 690; m < 740; m++) top = Math.max(top, solar(at('2026-06-21T00:00') + m * 60000, 121.5149, 25.0377).el); near(top, 88.4, 0.15, 'solstice noon');
near(solar(at('2026-10-01T09:00'), 121.5, 25).az, 119, 6); assert.equal(clockHours(0.4), 12); assert.equal(clockHours(1), 24);

// 真實資料
const taipei = checkSlice(read('taipei-20261001')), gfs = checkSlice(read('gfs-20260628'));
const packs = { '象山・信義': { lon: 121.5704, lat: 25.0306 }, 淡水: { lon: 121.428, lat: 25.166 }, 九份: { lon: 121.844, lat: 25.109 }, 日月潭: { lon: 120.91, lat: 23.865 } };
assert(covers(taipei, packs['象山・信義']) && !covers(taipei, packs['淡水']) && !covers(taipei, packs['日月潭']));
const rows = [];
for (const [date, t] of [['2026-10-01', 0.4], ['2026-10-01', 0.9], ['2026-10-02', 0.39], ['2026-10-02', 0.7], ['2026-10-02', 0.8833]]) {
  const st = worldState(taipei, packs['象山・信義'], date, t), k = describe(taipei, st);
  rows.push({ 時間: k.badge.slice(5), 狀態: st.wind.status, 風: k.lines[0].slice(0, 22), 雲量: st.cloud, '雨 mm/h': st.rainMm, '→ 風去向(x,z)': st.look.windDir.map((x) => x.toFixed(2)).join(','), '→ 風幅': +st.look.windAmp.toFixed(2), '→ 雲': +st.look.cloud.toFixed(2), '→ 雨': +st.look.rain.toFixed(2), '→ 日高': +st.look.sunEl.toFixed(1), '→ 夜': +st.look.night.toFixed(2) });
}
console.table(rows);
assert.equal(rows[0].狀態, 'daily'); assert.equal(rows[1].狀態, 'observed'); assert.equal(rows[2].狀態, 'observed'); assert(rows[4]['雨 mm/h'] === 2.5 && rows[3]['雨 mm/h'] === 0);
const field = Object.entries(packs).map(([名, p]) => { const st = worldState(gfs, p, '2026-06-28', (8 - 6) / 15); return { 名, 狀態: st.wind.status, 風: describe(gfs, st).lines[0], 雲: st.cloud }; }); console.table(field);
assert(field.every((f) => f.狀態 === 'observed' && f.雲 === null)); assert(new Set(field.map((f) => f.風)).size > 2, 'the field differs between places');
assert.equal(worldState(gfs, { lon: 139.7, lat: 35.6 }, '2026-06-28', 0.2).wind.status, 'outside'); assert.equal(worldState(gfs, { lon: 139.7, lat: 35.6 }, '2026-06-28', 0.2).look.windAmp, null, 'no value outside the field');
for (const s of [taipei, gfs]) { assert(KINDS[s.kind] && !/即時|live/i.test(JSON.stringify([s.title, s.quality]))); const text = JSON.stringify(s); assert(!/\/Users\/|key=|token|secret/i.test(text), 'no private path or key'); }

// 遲到的回應
const gates = {}, replay = createReplay((id) => new Promise((ok) => { gates[id] = () => ok(read(id)); }));
const first = replay.open('taipei-20261001', packs['象山・信義']), second = replay.open('gfs-20260628', packs['日月潭']);
gates['gfs-20260628'](); assert.deepEqual(await second, { ok: true, covered: true }); gates['taipei-20261001'](); assert.deepEqual(await first, { stale: true });
assert.equal(replay.slice.source_id, 'noaa-gfs-025-10m'); assert.deepEqual(replay.dates(), ['2026-06-28']); replay.close(); assert.equal(replay.at(0.4), null); assert.equal(replay.active, false);
console.log(JSON.stringify({ status: 'pass', sunrise: hm(T.rise).toFixed(2), sunset: hm(T.set).toFixed(2), bytes: ['taipei-20261001', 'gfs-20260628'].map((f) => readFileSync(new URL(`../../web/world/${f}.json`, import.meta.url)).length) }));
