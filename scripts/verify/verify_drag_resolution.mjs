#!/usr/bin/env node
// 拖曳時的解析度：快的裝置不降，慢的裝置逐級降、停下恢復；連續兩次拖曳都跟不上才改用輕量細節。
// 直接取 web/main.js 的 updateResolution 原文執行，避免測試與實作各寫一份。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const main = readFileSync(new URL('../../web/main.js', import.meta.url), 'utf8');
const body = main.match(/function updateResolution\(now\) \{[\s\S]*?\n\}/)?.[0];
const onEnd = main.match(/controls\.addEventListener\('end', \(\) => (\{[^\n]*\})\);/)?.[1];
assert.ok(body && onEnd, '找不到 updateResolution 或放手時的結算');
function device({ lod = 1, auto = true } = {}) {
  return new Function('LAB', 'quality', `
    let viewChanged=false, motionFrames=0, slowFrames=0, lastMotion=-Infinity, strained=0, hardDrags=0;
    let lastCrowdFrame=-Infinity, dirty=false, lowPower=false, currentDpr=2, eased=false, now=0;
    const displayDpr=()=>2, renderer={setPixelRatio(){}}, ease=()=>{eased=true};
    ${body}
    const run=(moving,ms,count)=>{const seen=[];for(let i=0;i<count;i++){now+=ms;viewChanged=moving;updateResolution(now);seen.push(currentDpr/2)}return seen};
    return {drag:(ms,count=40)=>{const seen=run(true,ms,count);${onEnd}return seen},coast:(ms,count)=>run(true,ms,count),rest:()=>run(false,16,30).at(-1),eased:()=>eased};
  `)({ lod }, { value: auto ? 'auto' : 'fine' });
}
const fast = device();
for (let i = 0; i < 4; i++) { assert.deepEqual([...new Set(fast.drag(16))], [1], '快的裝置拖曳時不可降解析度'); assert.equal(fast.rest(), 1); }
assert.equal(fast.eased(), false);
const slow = device(), seen = slow.drag(50);
assert.deepEqual([...new Set(seen)], [1, 0.84, 0.7], '慢的裝置應逐級降低');
assert.ok(seen.indexOf(0.84) >= 6, '至少連續六幀跟不上才降級');
assert.equal(slow.rest(), 1, '停下後恢復原解析度'); assert.equal(slow.eased(), false, '只有一次跟不上不改細節');
slow.drag(50); slow.rest(); assert.equal(slow.eased(), true, '第二次仍跟不上就改用輕量');
const glide = device(); glide.drag(50); glide.coast(50, 10); glide.drag(50); glide.coast(50, 10); glide.rest();
assert.equal(glide.eased(), true, '兩次拖曳之間鏡頭仍在滑行也要各算一次');
const fine = device({ auto: false }); for (let i = 0; i < 4; i++) { fine.drag(50); fine.rest(); }
assert.equal(fine.eased(), false, '使用者選精緻時不自動改細節');
assert.deepEqual([...new Set(device({ lod: 0 }).drag(50))], [1, 0.84], '關掉 lod 時與原版相同');
console.log('verify_drag_resolution: 快慢裝置、慣性滑行、精緻固定、關閉開關皆符合');
