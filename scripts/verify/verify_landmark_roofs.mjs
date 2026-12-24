// 沿輪廓長的大屋面：不得超出自己的輪廓、不得高過登記高度，屋面法向要朝上。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LANDMARK_BUILDERS, hexToRgb01 } from '../../web/landmarks-geo.js';
import { Solids, S } from '../../web/geometry.js';
import { distToRing, ptInRing } from '../../web/shape-utils.js';

const list = JSON.parse(fs.readFileSync(new URL('../../web/landmarks.json', import.meta.url))).landmarks;
for (const l of list) assert(LANDMARK_BUILDERS[l.kind], `${l.name} 的造形 ${l.kind} 不存在`);
const c = Math.cos(0.4), s = Math.sin(0.4), turn = ([x, y]) => [x * c - y * s + 30, x * s + y * c - 12];
const box = [[-110, -75], [110, -75], [110, 75], [-110, 75]].map(turn);
const disc = Array.from({ length: 30 }, (_, i) => turn([70 * Math.cos(i * Math.PI / 15), 70 * Math.sin(i * Math.PI / 15)]));
const bend = [[-110, -75], [110, -75], [110, 75], [60, 75], [60, -20], [-60, -20], [-60, 75], [-110, 75]].map(turn);
for (const [kind, ring, L, W, h, holes = []] of [['vault', box, 220, 150, 34], ['vault', bend, 220, 150, 30], ['stand', bend, 220, 150, 32], ['bowl', disc, 140, 140, 18, [disc.map(([x, y]) => [30 + (x - 30) * 0.7, -12 + (y + 12) * 0.7])]], ['rampart', bend, 220, 150, 6, []], ['compound', bend, 220, 150, 5], ['compound', box, 220, 150, 5, [disc]], ['tent', disc, 140, 140, 30], ['banyan', box, 220, 150, 36], ['folded', box, 220, 150, 273], ['pagoda', box, 220, 150, 37]]) {
  for (const rings of [ring, [...ring].reverse()]) {
    const sol = new Solids(), top = LANDMARK_BUILDERS[kind](sol, { rings: [rings, ...holes], rect: { cx: 30, cy: -12, ang: 0.4, L, W }, h }, 0, 5, 6, hexToRgb01('#888888'));
    assert(Math.abs(top - 6 - h) < 5, `${kind} 頂高 ${top}`);
    let up = 0;
    for (let i = 0; i < sol.vLen; i++) {
      const x = sol.P[i * 3] / S, z = sol.P[i * 3 + 1] / S, y = -sol.P[i * 3 + 2] / S;
      assert([x, y, z].every(Number.isFinite), kind);
      assert(z > 4 && z < top + 0.6, `${kind} 高度 ${z}`);
      assert(ptInRing(x, y, ring) || distToRing(x, y, ring) < 1.2, `${kind} 超出輪廓 ${distToRing(x, y, ring).toFixed(1)} m`);
      if (sol.N[i * 3 + 1] > 0.5) up++;
    }
    assert(up > 3, `${kind} 沒有朝上的屋面`);
  }
}
console.log(JSON.stringify({ status: 'pass', landmarks: list.length }));
