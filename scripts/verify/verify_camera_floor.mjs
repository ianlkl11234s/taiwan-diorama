// 鏡頭不鑽進地形：連續平移、壓低、放大，鏡頭都在地面之上，中心會貼回地表，且不會突然跳動。
import assert from 'node:assert/strict';
import { cameraFloor } from '../../web/camera-floor.js';
const unit = .001, reach = .8;
const hill = (x, z) => Math.max(Math.abs(x), Math.abs(z)) > reach ? -Infinity : .1 + .35 * Math.exp(-(x * x + z * z) / .05);
const floor = cameraFloor({ height: hill, unit: () => unit, reach });
let target = { x: -.5, y: -.27, z: 0 }, position = { x: -.5, y: -.2, z: .3 }, worst = Infinity, jump = 0;
for (let i = 0; i < 90; i++) floor.apply(position, target, { follow: true });
assert.ok(Math.abs(target.y - hill(target.x, target.z)) < .002, '中心應回到地表');
for (let i = 0; i < 400; i++) {                    // 貼著地面橫越整座山
  const before = position.y;
  for (const p of [position, target]) p.x += .0025;
  position.y -= .002;                              // 使用者同時一直往下壓
  floor.apply(position, target, { follow: true });
  worst = Math.min(worst, position.y - hill(position.x, position.z)); jump = Math.max(jump, Math.abs(position.y - before));
}
assert.ok(worst > unit * 1.6, `離地 ${worst / unit} m`);
assert.ok(jump < .02, `單步跳動 ${jump / unit} m`);
for (let i = 0; i < 90; i++) floor.apply(position, target, { follow: true });
assert.ok(Math.abs(target.y - hill(target.x, target.z)) < .01, '翻過山後中心要跟著降下來');
floor.reset(); target = { x: .4, y: .6, z: 0 }; position = { x: .4, y: .7, z: .3 };
for (let i = 0; i < 60; i++) floor.apply(position, target, { follow: true });
assert.equal(target.y, .6);                        // 繞著地標半空中看，不拉回地面
const far = { x: 0, y: 1, z: 6 }, middle = { x: 0, y: -.2, z: 0 };
floor.reset(); floor.apply(far, middle, { follow: true });
assert.deepEqual([far.y, middle.y], [1, -.2]);     // 遠看整座模型時構圖不變
console.log(`Camera floor OK, lowest ${(worst / unit).toFixed(1)} m above ground, largest step ${(jump / unit).toFixed(1)} m`);
