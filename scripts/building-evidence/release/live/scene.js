import sites from './sites.json' with {type:'json'};
import manifest from '../approved.json' with {type:'json'};

const el=id=>document.getElementById(id);
const options=el('site');
const buttons=selector=>[...document.querySelectorAll(selector+' button')];
const mark=(selector,i)=>buttons(selector).forEach((b,j)=>b.setAttribute('aria-pressed',String(j===i)));
for(const [id,city,name] of sites)options.add(new Option(city+' · '+name,id));
options.value=sites.some(s=>s[0]===location.hash.slice(1))?location.hash.slice(1):sites[0][0];
// A new page drops the preceding WebGL context, pack and any pending tile requests.
options.onchange=()=>{location.hash=options.value;};
window.addEventListener('hashchange',()=>location.reload());
el('retry').onclick=()=>location.reload();
const status=text=>{el('status').textContent=text;};
function failed(message,retry=true){
  el('panel').hidden=true;
  el('notice').hidden=false;
  el('retry').hidden=!retry;
  status(message);
  el('canvas').replaceChildren();
  delete window.__dioramaPacks;
}
function generate(params){
  const worker=new Worker(new URL('../../../../web/gen/worker.js',import.meta.url),{type:'module'});
  let timer;
  return new Promise((resolve,reject)=>{
    timer=setTimeout(()=>reject(Error('timeout')),120000);
    worker.onerror=()=>reject(Error('worker'));
    worker.onmessage=({data})=>{
      if(data.type==='progress')status(data.stage+'　'+Math.round(data.frac*100)+'%');
      else if(data.type==='done')resolve(data.pack);
      else reject(Error(data.code));
    };
    worker.postMessage({id:1,params});

  }).finally(()=>{clearTimeout(timer);worker.terminate();});
}
function connect(study){
  let selected=study.chosen;
  function aim(view){
    const r=study.rows[selected];
    study.focus(['block','roof','edge'][view],selected);
    mark('.views',view);
    el('which').textContent='第 '+(selected+1)+' / '+study.rows.length+' 棟';
    el('count').textContent='這棟的增建面積減少 '+r.removed.toFixed(2)+' m²';
  }
  buttons('.modes').forEach((b,i)=>b.onclick=()=>{
    try{mark('.modes',Number(study.change(i===1)));}
    catch{failed('模型資料已變動，停止套用。');}
  });
  buttons('.views').forEach((b,i)=>b.onclick=()=>aim(i));
  for(const [id,step] of [['prev',-1],['next',1]]){
    el(id).hidden=study.rows.length===1;
    el(id).onclick=()=>{selected=(selected+step+study.rows.length)%study.rows.length;aim(1);};
  }
  aim(1);
  el('notice').hidden=true;
  el('panel').hidden=false;
}
async function start(){
  const [key,,,host]=sites.find(s=>s[0]===options.value);
  el('back').href='../#'+key+'/1';
  if(!globalThis.crypto?.subtle || !document.createElement('canvas').getContext('webgl2') ||
    (Math.min(screen.width,screen.height)<900 && (matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent))))
    return failed('互動模型需要支援 WebGL 2 的電腦與安全連線。請返回觀察誌查看同鏡位對照。',false);
  const [,lon,lat,size_m,rows]=manifest.find(r=>r[0]===key);
  window.__roofDemo={key,host,count:rows.length};
  const started=performance.now();
  const pack=await generate({name:key,lon,lat,size_m,seed:20261211});
  window.__roofDemo.packMs=performance.now()-started;
  status('正在核對建物、屋頂及水塔…');
  window.__dioramaPacks={preview:pack};
  const frame=document.createElement('iframe');
  frame.title='可旋轉的微縮街區';
  frame.src='./web/viewer.html?gen=preview&style=city&time=0.37&dof=off&lab=compose:0';
  el('canvas').append(frame);
  const start=performance.now();
  for(;;){
    await new Promise(resolve=>setTimeout(resolve,100));
    const w=frame.contentWindow;
    if(w?.__diorama?.failed || performance.now()-start>150000)
      return failed('無法核對完整模型或啟動繪圖。這一框沒有開放切換。');
    if(w?.__diorama?.settled && w.__roofStudy){
      w.document.getElementById('c').addEventListener('webglcontextlost',()=>failed('繪圖中斷，請重新載入。'));
      connect(w.__roofStudy);
      return;
    }
  }
}
start().catch(e=>{console.warn(e);failed('無法讀取這一框的資料，請檢查網路或返回觀察誌。');});
