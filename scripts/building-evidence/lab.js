import frames from './frames.json';
import {audit} from './audit.js';
const lab=document.querySelector('#lab'), site=document.querySelector('#site'), status=document.querySelector('#status');
for(const [id,name] of frames) site.add(new Option(name,id));
const wait = async f => {
  const t=performance.now();
  while(!f()){
    if(performance.now()-t>120000) throw Error('lab timeout');
    await new Promise(r=>setTimeout(r,60));
  }
};
const worker=()=>lab.contentWindow;
const viewer=()=>worker().document.querySelector('#v');
let current;
async function load(params) {
  await wait(()=>worker().__gen);
  status.textContent='建包中';
  const result=await worker().__gen.run({...params,seed:20261211});
  if(result.error) throw Error(result.message);
  current=params.name;
  const pack=worker().__last;
  worker().__dioramaPacks={v:pack};
  status.textContent=params.title+' · '+pack.buildings.length;
  return result.wall;
}
async function show(mode, type='') {
  const frame=viewer();
  frame.style.display='block';
  const previous=frame.contentDocument;
  frame.src='../viewer.html?gen=v&style=city&time=0.37&dof=off&lab=compose:0&variant='+mode+'&only='+encodeURIComponent(type);
  await wait(()=>frame.contentDocument!==previous && frame.contentWindow?.__diorama?.settled);
  return frame.contentWindow.__evidence.summary();
}
async function select(mode){
  const [name,title,,lon,lat,size_m]=frames.find(r=>r[0]===site.value);
  if(current!==name) await load({name,title,lon,lat,size_m});
  await show(mode);
}
site.onchange=()=>select('before');
for(const mode of ['before','after']) document.querySelector('#'+mode).onclick=()=>select(mode);
window.labAPI={load,show,audit:()=>audit(worker().__last),capture:cam=>viewer().contentWindow.__evidence.capture(cam)};
if(!location.search.includes('auto')) select('before');
