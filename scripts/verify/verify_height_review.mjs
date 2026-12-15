#!/usr/bin/env node
import assert from 'node:assert/strict';
import { isHeightReviewCandidate, reviewHeights, ruralFinishes } from '../../web/gen/height-review.js';

const square = (x, y, s = 8) => [[[x - s, y - s], [x + s, y - s], [x + s, y + s], [x - s, y + s]]];
const candidate = { id: 'candidate', h: 36, f: 12, src: 'ours2', rings: square(0, 0) };
const neighbors = Array.from({ length: 8 }, (_, i) => {
  const a = i * Math.PI / 4;
  return { id: `n${i}`, h: 10, src: 'ours2', rings: square(Math.cos(a) * 180, Math.sin(a) * 180) };
});
const at = (x, y, count = 8) => Array.from({ length: count }, (_, i) => {
  const a = i * Math.PI / 4;
  return { id: `${x}/${y}/${i}`, h: 10, src: 'ours2', rings: square(x + Math.cos(a) * 180, y + Math.sin(a) * 180) };
});
// 覆蓋圓心附近約 1/3，且候選位在選框邊緣；鄰棟來自同次請求的框外資料。
const cover = [[[-200, -200], [50, -200], [50, 200], [-200, 200]]];
assert.equal(reviewHeights([candidate], [candidate, ...neighbors], [cover]), 1);
assert.deepEqual(candidate.review, { height: 15, median: 10, neighbors: 8, cover: 0.66 });
assert.equal(candidate.h, 36, '核閱不得改寫 h');
assert.equal(candidate.f, 12, '核閱不得改寫 f');

const centerOnly = { id: 'center-only', h: 36, f: 12, src: 'ours2', rings: square(0, 0) };
const sampled = neighbors.map((b) => ({ id: b.id, h: b.h, _reviewCenter: [(b.rings[0][0][0] + b.rings[0][2][0]) / 2, (b.rings[0][0][1] + b.rings[0][2][1]) / 2] }));
assert.equal(reviewHeights([centerOnly], sampled, [cover]), 1, '只含鄰棟中心點的抽樣仍須可核閱');

const noCover = { ...candidate, review: undefined, id: 'no-cover', rings: square(400, 0) };
const tooFew = { ...candidate, review: undefined, id: 'few', rings: square(800, 0) };
const explicit = { ...candidate, review: undefined, id: 'explicit', src: 'ov_osm', rings: square(0, 400) };
const poi = { ...candidate, review: undefined, id: 'poi', poi: 'comm', rings: square(0, -400) };
assert.equal(isHeightReviewCandidate({ ...candidate, src: 'tc114' }), false, '官方建物不可成為核閱候選');
assert.equal(isHeightReviewCandidate({ ...candidate, src: 'v4_addr_h' }), false, '門牌樓層校準不可成為核閱候選');
assert.equal(isHeightReviewCandidate({ ...candidate, on: 0 }), false, '屋頂／掛載量體不可成為核閱候選');
assert.equal(isHeightReviewCandidate({ ...candidate, kind: 'warehouse' }), false, '倉儲不可成為核閱候選');
assert.equal(isHeightReviewCandidate({ ...candidate, lm: 'tower' }), false, '地標不可成為核閱候選');
assert.equal(reviewHeights([noCover], [noCover, ...at(400, 0)], [cover]), 0, '無農／池覆蓋不可標記');
assert.equal(reviewHeights([tooFew], [tooFew, ...at(800, 0, 3)], [square(800, 0, 200)]), 0, '少於四棟鄰居不可標記');
assert.equal(reviewHeights([explicit], [explicit, ...at(0, 400)], [square(0, 400, 200)]), 0, 'OSM 明標高度不可標記');
assert.equal(reviewHeights([poi], [poi, ...at(0, -400)], [square(0, -400, 200)]), 0, 'POI／工商建物不可標記');

const sparse = { ...candidate, review: undefined, id: 'sparse', h: 48, rings: square(0, 800) };
assert.equal(reviewHeights([sparse], [sparse, ...at(0, 800, 4)], [square(0, 800, 200)]), 1,
  '稀疏農漁區的極端弱來源高度應可核閱');
assert.deepEqual(sparse.review, { height: 15, median: 10, neighbors: 4, cover: 1 });

const sparseNotExtreme = { ...candidate, review: undefined, id: 'sparse-not-extreme', h: 40, rings: square(400, 800) };
const sparseLowCover = { ...candidate, review: undefined, id: 'sparse-low-cover', h: 48, rings: square(800, 800) };
assert.equal(reviewHeights([sparseNotExtreme], [sparseNotExtreme, ...at(400, 800, 4)], [square(400, 800, 200)]), 0,
  '稀疏樣本不足以核閱非極端高度');
assert.equal(reviewHeights([sparseLowCover], [sparseLowCover, ...at(800, 800, 4)], [cover]), 0,
  '稀疏樣本需要高比例農／池覆蓋');
console.log('verify_height_review: ok');

const rural={n:10,step:20,half:100,cells:new Uint8Array(100).fill(40)};
const shed={h:6,rings:[[[-15,-5],[15,-5],[15,5],[-15,5]]]};
const row=[shed,{...shed,poi:'temple'},{...shed,h:15},{h:7,rings:square(0,0)}];
assert.deepEqual([...ruralFinishes(row,rural)],[-2,0,0,-1]);
rural.cells.fill(80);
assert.equal(ruralFinishes(row,rural),null);
const ponds=[-80,0,80].map(x=>({kind:'pond',area:400,rings:square(x,50,10)}));
assert.equal(ruralFinishes(row,rural,ponds.slice(1))[0],0);
assert.equal(ruralFinishes(row,rural,ponds)[0],-2);
rural.cells.fill(50);
assert.equal(ruralFinishes(row,rural,ponds)[0],0);
