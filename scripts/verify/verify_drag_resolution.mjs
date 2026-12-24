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
// 黃昏光暈的離屏畫面：跟不上才停用多重取樣，停下恢復；快的裝置、其他時段與鏡頭效果都不受影響。
const edges = main.match(/function updateEdges\(now\) \{[\s\S]*?\n\}/)?.[0];
assert.ok(edges, '找不到 updateEdges');
function dusk({ duskGlow = true, focusMode = 'off', crowdMode = false } = {}) {
  return new Function('duskGlow', 'focusMode', 'crowdMode', `
    let viewChanged=false, dirty=false, plainEdges=false, motionPace=16, paceTick=-Infinity, paceMotion=-Infinity, now=0;
    ${edges}
    return {run:(moving,...times)=>{const seen=[];for(const ms of times){now+=ms;viewChanged=moving;dirty=false;updateEdges(now);seen.push(plainEdges)}return seen},dirty:()=>dirty};
  `)(duskGlow, focusMode, crowdMode);
}
const mix = Array.from({ length: 60 }, (_, i) => i % 2 ? 16.7 : 33.3), smooth = Array(60).fill(16.7), still = Array(14).fill(16.7);
assert.ok(!dusk().run(true, ...smooth, 90, ...smooth).includes(true), '流暢時單獨頓一下不可停用');
const forty = dusk(), run = forty.run(true, ...mix);
assert.ok(run.at(-1) && run.indexOf(true) >= 5, '每秒 40 幀應停用，且不能只看一兩幀');
assert.ok(!forty.run(true, ...smooth).includes(false), '變快後在鏡頭停下前不可恢復，避免閃爍');
assert.equal(forty.run(false, ...still).at(-1), false, '停下後恢復'); assert.ok(!forty.run(true, 5000, 16.7).includes(true), '靜止時間不算掉幀');
for (const other of [{ duskGlow: false }, { focusMode: 'lens' }, { crowdMode: true }]) assert.ok(!dusk(other).run(true, ...mix).includes(true), '只用在黃昏光暈的一般視角');
console.log('verify_drag_resolution: 快慢裝置、慣性滑行、精緻固定、關閉開關與黃昏邊緣皆符合');
