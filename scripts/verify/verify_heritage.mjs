// New landmarks may replace only the buildings that lie on their own outline.
import assert from 'node:assert/strict';
import { locations } from '../../web/places/index.js';
import { heritage } from '../../web/places/heritage.js';
import { overlap } from '../../web/places/outline.js';
import { planPlaces } from '../../web/places/spatial.js';
import { tmerc } from '../../web/gen/geom.js';

const near = {
  // The tower goes; the hall, the gate wing and both villas around it stay.
  deyue: { gone: [[[-6.3, -0.3], [-2.7, 0.3], [-3.3, 4.3], [-7, 3.7]]],
    kept: [[[-9.3, -17.7], [-1.3, -13.7], [-8.9, 1.2], [-16.8, -2.9]], [[-11.5, 1.4], [-7.4, 3.5], [-11.1, 10.7], [-15.2, 8.7]], [[4.1, -19.4], [19.1, -13], [15.1, -2], [-0.4, -7.8]], [[5.6, 1.8], [9.2, 3.5], [7.5, 7], [4, 5.3]]] },
  chen: { gone: [[[-1.2, -31.5], [10.4, -29.1], [8, -17.5], [-6, -8.4]], [[-2.6, 1.3], [7.8, 2.9], [6, 15.3], [-4.5, 13.7]], [[6.5, -12.4], [16.9, -10.8], [13.9, 1.5], [4.6, 0]]],
    kept: [[[-12.6, -29.9], [-4.3, -28.8], [-5.6, -18.5], [-13.8, -19.5]], [[15.2, -5.3], [25.6, -3.7], [23.7, 8.7], [13.3, 7.1]], [[-24, -17.7], [-18.3, -16.2], [-23.6, 8.5], [-27.8, 7.4]]] },
  anping: { gone: [[[1, -8.1], [39.3, 2.5], [90.5, -11.4], [56.9, -95.2], [-15.8, -50.7]]],
    kept: [[[-73.7, -12.5], [-64, -1.7], [-77.2, 5.3], [-82.3, -9.6]], [[92.9, -28.3], [95.1, -19.6], [89.6, -18.1], [87.5, -26.9]], [[-18.1, -70.7], [-18.1, -62.8], [-24.1, -62.8], [-24.1, -70.7]]] },
};
for (const [id, { gone, kept }] of Object.entries(near)) {
  const [plan] = (await planPlaces({ project: tmerc(...locations[id]).fwd, half: 400 })).filter((p) => p.id === id);
  const north = (ring) => ring.map(([x, z]) => [x, -z]);
  gone.forEach((r, i) => assert(plan.omit(north(r)), `${id} should replace outline ${i}`));
  kept.forEach((r, i) => assert(!plan.omit(north(r)), `${id} removed neighbour ${i}: ${overlap(r, heritage[id].outlines).toFixed(2)}`));
}
// Bridges and ruins must leave the ground alone.
for (const id of ['zhuwei', 'longteng']) {
  const [plan] = (await planPlaces({ project: tmerc(...locations[id]).fwd, half: 400 })).filter((p) => p.id === id);
  for (const [x, y] of [[0, 0], [4, 3], [-88, -76]]) assert.equal(plan.weight(x, y), 0, id);
}
// Older landmarks follow their models too, not a circle around the centre.
for (const [id, kept] of [['depot', [[[60, -20], [70, -20], [70, -10], [60, -10]]]], ['keelung', [[[-30, -20], [4, -20], [4, 20], [-30, 20]]]]]) {
  const [plan] = (await planPlaces({ project: tmerc(...locations[id]).fwd, half: 400 })).filter((p) => p.id === id);
  for (const r of kept) assert(!plan.omit(r.map(([x, z]) => [x, -z])), id + ' removed a neighbour');
}
console.log(JSON.stringify({ status: 'pass', landmarks: Object.keys(heritage).length }));
