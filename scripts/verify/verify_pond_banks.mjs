import assert from 'node:assert/strict';
import { pondBanks } from '../../web/gen/pond-banks.js';

function run(k, obstacle, other = true, satellite = null) {
  const size = 128*k;
  const labels = new Uint8ClampedArray(size*size*4);
  const farm = new Uint8ClampedArray(labels.length);
  for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
    const i = 4*(y*size+x);
    if (x===60*k && obstacle==='road') labels[i+3]=255;
    if (x===60*k && obstacle==='field') farm[i]=188;
    if (x===60*k && obstacle==='canal') farm[i+2]=252;
    if (y<40*k || y>90*k) continue;
    if (x>=10*k && x<=50*k) { labels[i]=8; labels[i+3]=255; }
    if (other && x>=70*k && x<=110*k) { labels[i]=16; labels[i+3]=255; }
  }
  const added = pondBanks(labels,farm,size,k,[0,190,240],satellite);
  const at = (x,y=60) => farm[4*(y*k*size+x*k)+2];
  assert.equal(at(4,4),0);
  assert.equal(at(30),190);
  if (obstacle || !other) {
    assert.equal(added,0);
    assert.ok(at(56)<80);
    if (obstacle) assert.equal(at(60),obstacle==='canal'?252:0);
  } else {
    assert.ok(at(54)>140 && at(66)>140);
    assert.ok(at(60)<80,'池與池之間須留埂');
    assert.ok(at(60,20)===0,'不朝開放空地延伸');
    assert.ok(at(66)>at(54),'兩口池保留不同色澤');
    assert.ok(added>0);
  }
}
for (const k of [0.5,1,2]) {
  run(k,null);
  run(k,null,false);
  const water=new Uint8Array((128*k)**2).fill(80);
  run(k,null,false,water);
  run(k,'road',true,water);
  for(const obstacle of ['road','field','canal']) run(k,obstacle);
}
// 南側是歷史水面，北側為旱地。兩側使用同一組種子，確保無鏡像、無新增孤池。
function compareBanks(k, value) {
  const size=128*k, labels=new Uint8ClampedArray(size*size*4), farm=new Uint8ClampedArray(labels.length);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const j=4*(y*size+x);
    if(x<48*k || x>=76*k){ labels[j]=x<48*k?8:16; labels[j+3]=255; }
    if(y===size/2){labels[j]=0;labels[j+3]=255}
  }
  const cover=value==null?null:{n:2,cells:Uint8Array.of(value,value,80,80)};
  pondBanks(labels,farm,size,k,[0,210,230],null,cover);
  return (x,y,c=2)=>farm[4*(Math.floor(y*k)*size+Math.floor(x*k))+c];
}
for(const k of [.5,1,2]){
  const at=compareBanks(k,30), original=compareBanks(k,null), unknown=compareBanks(k,0);
  assert.equal(at(24,112),210);
  assert.ok(at(54,112)<100 && at(54,16)>140);
  assert.ok(at(54,112,1)>at(60,112,1));
  assert.equal(at(54,64,1),0);
  assert.equal(unknown(54,112),original(54,112));
}
console.log('verify_pond_banks: ok');
