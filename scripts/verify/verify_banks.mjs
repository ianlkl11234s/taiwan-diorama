// 湖岸斜坡：只動大湖岸邊幾公尺的陸地，不墊高、不動水面、車道與遠處地形；鋸齒牆的落差要明顯變小。
import assert from 'node:assert/strict';
import { softBanks, softSeabed } from '../../web/inland-water.js';

const make = () => {
  const N = 200, M = N + 1, half = 200, step = 2, E = new Float32Array(M * M), WL = new Float32Array(M * M).fill(NaN);
  for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) {
    const x = -half + j * step, y = half - i * step, wet = x < -20 + 0.35 * y;   // 斜的岸線在格網上就是階梯
    E[i * M + j] = wet ? 90 : 113; if (wet) WL[i * M + j] = 100;
  }
  return { E, WL, M, step, half, seaLevel: null };
};
const lake = [{ kind: 'lake', area: 60000, level: 100 }], cliff = (s) => { let most = 0; for (let k = 0; k < s.E.length; k++) if (!Number.isFinite(s.WL[k])) for (const j of [k + 1, k + s.M]) if (j < s.E.length && (j % s.M) && !Number.isFinite(s.WL[j])) most = Math.max(most, Math.abs(s.E[k] - s.E[j])); return most; };
const edge = (s) => { let most = 0; for (let k = 0; k + 1 < s.E.length; k++) if ((k + 1) % s.M && Number.isFinite(s.WL[k]) !== Number.isFinite(s.WL[k + 1])) most = Math.max(most, Math.max(s.E[k], s.E[k + 1]) - 100); return most; };
const a = make(), b = make(), n = softBanks(b, lake);
assert(n > 200, `${n}`); assert.equal(edge(a), 13); assert(edge(b) < 4.5, `岸邊第一格的落差 ${edge(b)}`); assert(cliff(b) < 7, `${cliff(b)}`);
for (let k = 0; k < a.E.length; k++) { assert(b.E[k] <= a.E[k]); if (Number.isFinite(a.WL[k])) assert.equal(b.E[k], a.E[k]); const x = -200 + (k % a.M) * 2, y = 200 - Math.floor(k / a.M) * 2; if ((x + 20 - 0.35 * y) / Math.hypot(1, 0.35) > 9.5) assert.equal(b.E[k], a.E[k], '離岸較遠的地形不變'); }
for (const water of [[{ kind: 'river', area: 9e5, level: 100 }], [{ kind: 'pond', area: 900, level: 100 }], []]) { const c = make(); assert.equal(softBanks(c, water), 0); assert.deepEqual(c.E, a.E); }
const road = make(); softBanks(road, lake, (x) => x < 0); for (let k = 0; k < a.E.length; k++) if (-200 + (k % a.M) * 2 < 0) assert.equal(road.E[k], a.E[k], '車道不動');
// 海床：筆直的深淺交界變成緩坡，岸線、陸地與靠岸的淺水不變。
const sea = () => { const M = 401, step = 2.5, E = new Float32Array(M * M); for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) E[i * M + j] = i < 60 ? 8 : i + j * 0.4 < 260 ? -4 : -38; const WL = E.map((z) => z < 0 ? 0 : NaN); for (let i = 300; i < 330; i++) for (let j = 300; j < 330; j++) { E[i * M + j] = -2; WL[i * M + j] = -1.2; } return { E, WL, M, step, seaLevel: 0 }; };
const jump = (s) => { let most = 0; for (let k = 0; k + s.M < s.E.length; k++) if (s.WL[k] === 0 && s.WL[k + s.M] === 0) most = Math.max(most, Math.abs(s.E[k] - s.E[k + s.M])); return most; };
const p = sea(), q = sea(), t0 = performance.now(); softSeabed(q); const took = performance.now() - t0;
assert.equal(jump(p), 34); assert(jump(q) < 2, `海床落差 ${jump(q)}`);
for (let k = 0; k < p.E.length; k++) { if (p.WL[k] !== 0) assert.equal(q.E[k], p.E[k], '陸地與低地魚塭不動'); else assert(q.E[k] < -0.3, '海還是海'); }
for (let j = 0; j < 200; j++) assert(Math.abs(q.E[61 * p.M + j] + 4) < 0.6, '靠岸淺水不變');
assert.equal(softSeabed({ E: new Float32Array(9), WL: new Float32Array(9), M: 3, step: 2, seaLevel: null }), 0);
console.log(JSON.stringify({ status: 'pass', seabed: +jump(q).toFixed(2), seabedMs: Math.round(took), changed: n, edge: +edge(b).toFixed(2), step: +cliff(b).toFixed(2) }));
