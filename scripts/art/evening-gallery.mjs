// A self-contained, offline review of actual still frames. No interpolation.
import fs from 'node:fs';
import assert from 'node:assert/strict';
const path='work/evening/';
const data={};
const pairs=[];
const read=(stage,id)=>JSON.parse(fs.readFileSync(path+stage+'/'+id+'.json'));
for(const id of ['xinyi','tainan','jiufen','chishang','harbor','lanyu']) {
  const run=read('after',id);
  assert(run.count>0 && run.vertices>0);
  for(const shot of run.photos) data[shot.name]=shot;
  if(['xinyi','tainan'].includes(id)) {
    const old=read('before',id);
    assert.equal(run.count,old.count);assert.equal(run.vertices,old.vertices);
    for(const shot of old.photos) {
      const next=data[shot.name];
      assert(next.cam.every((v,i)=>Math.abs(v-shot.cam[i])<1e-6));
      assert.deepEqual(shot.solar,next.solar);
      pairs.push(shot.name);
    }
  }
}
const groups={
  '信義夜色':['blue','dusk','evening','closing','last','midnight','late','dawn','noon'],
  '信義街廓':['street','street-late'],
  '南美館原二館':['gallery2','court','lamps'],
  '南美館一館':['gallery1'],
  '台南中西區':['town','town-lit','town-late'],
  '九份':['jiufen-lit','jiufen-late'],
  '池上':['chishang-lit','chishang-late'],
  '高雄港':['harbor-lit','harbor-late'],
  '蘭嶼':['lanyu-lit','lanyu-late'],
};
const images={};
for(const name of Object.values(groups).flat()) {
  for(const stage of pairs.includes(name)?['before','after']:['after']){
    const jpeg=fs.readFileSync(path+stage+'/'+name+'.jpg');
    assert(jpeg.length>12000);
    images[stage+name]='data:image/jpeg;base64,'+jpeg.toString('base64');
  }
}
fs.writeFileSync(path+'SOMEWHERE-night.html',`<!doctype html><html lang="zh-Hant"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>某處 · 城市入夜與南美館</title>
<style>
body{background:#10151f;color:#e9e8e3;margin:2vh auto;width:min(95%,1152px);font:15px/1.55 system-ui,sans-serif}
header,.row,nav{display:flex;align-items:center;gap:6px;flex-wrap:wrap}header,.row{justify-content:space-between}
h1{font:500 22px serif;margin:12px 0}small,footer{color:#a7b3c9;font-size:12px}button{border:1px solid #475263;padding:7px 12px;background:#161e2d;color:inherit;border-radius:6px;cursor:pointer;font:inherit;font-size:14px}button:hover{border-color:#ffdfae}button[aria-pressed=true]{color:#1e2025;background:#ffdfae;border-color:#ffdfae}
nav{margin:8px 0}figure{margin:10px 0;position:relative}img{width:100%;display:block;border-radius:6px}output{position:absolute;left:10px;top:10px;background:#0e1523cf;padding:4px 10px;border-radius:4px;font-size:14px}
p{margin:6px 0 16px;color:#d0d6e2}footer{border-top:1px solid #313e52;padding-top:10px}
@media(max-width:600px){button{font-size:13px;padding:6px 8px}h1{font-size:20px;margin:4px 0}output{font-size:11px;padding:2px 6px}}
</style>
<header><h1>某處　城市入夜與南美館</h1><small>2026.10.01　臺灣時間　／　微縮街景</small></header>
<nav id="places" aria-label="地點"></nav>
<figure><img id="photo" alt=""><output id="caption"></output></figure>
<div class="row"><nav id="hours" aria-label="時間"></nav><button id="compare">與舊版比較</button></div>
<p id="note"></p>
<footer>固定鏡位的 WebGL 實景模型輸出 · 1152 × 648 · 關閉車流光軌與玻璃外罩。太陽位置依日期及座標計算。店家開關燈、住宅與辦公室作息為示意。美術館兩館依圖資與建築特徵簡化建模。<br>
僅供驗收。© OpenStreetMap contributors · ODbL ｜ 內政部 DTM ｜ GEBCO ｜ Overture Maps ｜ Meta × WRI ｜ ESA WorldCover。其餘來源及使用限制見專案 data/SOURCE.md。</footer>
<script>
const groups=${JSON.stringify(groups)},data=${JSON.stringify(data)},photos=${JSON.stringify(images)};
const $=id=>document.getElementById(id);
let group=Object.keys(groups)[0],name='evening',old=false;
function clock(n) {return new Date(data[n].solar.minute*60000).toISOString().slice(11,16)}
function tabs(id,items,select,label,fn) {
  $(id).replaceChildren(...items.map(key=>{
    const b=document.createElement('button');b.textContent=label(key);
    b.setAttribute('aria-pressed',key===select);b.onclick=()=>{fn(key);old=false;show();$(id).children[items.indexOf(key)].focus({preventScroll:true})};return b;
  }));
}
function show(){
  tabs('places',Object.keys(groups),group,k=>k,k=>{
    group=k;name=groups[k].find(n=>clock(n)===clock(name))||groups[k][0];
  });
  tabs('hours',groups[group],name,clock,k=>name=k);
  $('photo').src=photos[(old?'before':'after')+name];
  $('photo').alt=$('caption').textContent=group+'　'+clock(name)+'　'+(old?'舊版':'新版');
  $('compare').hidden=!photos['before'+name];
  $('compare').textContent=old?'回到新版':'同鏡位看舊版';
  $('note').textContent=group.includes('二館')?'沿著五角形遮棚的透光孔，看下方的白色展間、玻璃門廳與階梯。':
    group.includes('一館')?'沿街兩翼在轉角門廳相接，院內保留天井，連廊通往後方新館。':
    group.includes('信義')?'留意商辦樓層與低樓層櫥窗的變化。入夜後先看辦公樓，再看午夜後還亮著的街角。':
    '切換晚間與凌晨，對照窗光、街道與沒有建築的暗部。';
}
$('compare').onclick=()=>{old=!old;show()};
show();
</script></html>`);
console.log(Object.keys(images).length,'photos;',pairs.length,'matching cameras');

// Exercise the generated file without relying on file:// navigation or a server.
if (process.argv.includes('--test')) {
  const {launchCloud}=await import('./cloud.mjs');
  const browser=await launchCloud();
  try {
    const page=await browser.newPage({viewport:{width:390,height:820}});
    await page.setContent(fs.readFileSync(path+'SOMEWHERE-night.html','utf8'));
    const visited=await page.evaluate(async()=>{
      const seen=new Set(), image=document.getElementById('photo');
      async function check() {
        await image.decode();
        if(image.naturalWidth!==1152||image.naturalHeight!==648||document.body.scrollWidth>innerWidth)throw Error(image.alt);
        seen.add(image.alt);
      }
      for(let i=0;i<document.querySelectorAll('#places button').length;i++) {
        document.querySelectorAll('#places button')[i].click();
        for(let j=0;j<document.querySelectorAll('#hours button').length;j++) {
          document.querySelectorAll('#hours button')[j].click();
          await check();
          const button=document.getElementById('compare');
          if (!button.hidden) {button.click();await check();button.click()}
        }
      }
      return seen.size;
    });
    assert.equal(visited,Object.keys(images).length);
    console.log('Decoded all frames and checked tabs at 390 px.');
  } finally {await browser.close()}
}
