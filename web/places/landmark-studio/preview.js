import sites from './sites.json';
import { HeightGrid } from '../../geometry.js';

const params = new URLSearchParams(location.search);
const id = params.get('id') || 'ntm';
const row = sites[id];
const frame = document.querySelector('iframe');
const status = document.querySelector('output');
const pick = document.querySelector('#pick');
const view = document.querySelector('#view');
const toggle = document.querySelector('#toggle');
const before = params.has('before');
for (const [key, s] of Object.entries(sites)) pick.add(new Option(s.name, key));
pick.value = id;
pick.onchange = () => { location.search = '?id=' + pick.value; };
toggle.textContent = before ? '看新版' : '看原版';
toggle.onclick = () => { location.search = '?id=' + id + (before ? '' : '&before'); };
for (const name of ['主要角度','高角度','另一側','俯視','街區']) view.add(new Option(name));

async function generate() {
  const [lon,lat] = row.center;
  const worker = new Worker(new URL('../../gen/worker.js', import.meta.url), {type:'module'});
  try {
    return await new Promise((resolve,reject) => {
      worker.onmessage = ({data}) => {
        if (data.type === 'done') resolve(data.pack);
        else if (data.type === 'progress') status.textContent = data.stage;
        else reject(Error(data.message));
      };
      worker.onerror = reject;
      worker.postMessage({id:1,params:{lon,lat,size_m:800,seed:20261211,name:id}});
    });
  } finally { worker.terminate(); }
}

// Use exactly the same terrain sample and camera on both sides of each pair.
function aim(index) {
  const d = frame.contentWindow.__diorama;
  const pack = window.__dioramaPacks.studio;
  const base = new HeightGrid(pack.meta,pack.height).bicubic(0,0) - (pack.meta.base_m || 0);
  const [w,l,h] = row.size;
  const radius = Math.max(w*.84,l,h*1.12);
  const [delta,el,factor] = [[-24,24,2.15],[39,45,2.42],[154,29,2.25],[0,89,2.36],[32,34,4.4]][index];
  const platform = ['fragrant','rinan','jiji'].includes(id) && index===2;
  const angles = {weather:[-33,-54,154,0,-46],hayashi:[38,-15,154,0,34],
    beimen:[47,-52,154,0,43],redhouse:[-65,38,154,0,32]};
  const az = 180-row.angle+(platform ? 108 : angles[id]?.[index] ?? delta);
  let dist = Math.max(index===4 ? 116 : 0, radius*factor*(id==="chengen" && index===1 ? 1.15 : id==="hayashi" ? 1.26 : id==="rinan" ? 1.33 : 1.0)) / 1000;
  const target = [id==='redhouse' ? -.034 : id==='rinan' ? .002 : 0,(base+h*.41)*.001,id==='redhouse'?-.009:id==='rinan'?-.003:0];
  if(id==='redhouse' && index===0){
    target[0]=target[2]=0;
    dist=.063;
  }
  const tilt = platform ? 46 : id==='beimen' && index===0 ? 37 : id==='weather' && index===4 ? 43 : el;
  d.setCamera(az,tilt,dist,target);
  // The viewer orbit control clamps very small subjects. Keep its target and
  // change only the camera distance for the synchronous capture.
  const {camera,THREE} = d._dbg();
  const center = new THREE.Vector3(...target);
  camera.position.sub(center).setLength(dist).add(center);
  camera.lookAt(center);
  camera.updateMatrixWorld();
  return {az,el:tilt,dist,target};
}

async function main() {
  status.textContent = '生成街區…';
  const pack = window.studioPack || await generate();
  window.__dioramaPacks = {studio:pack};
  const mode = before ? '' : params.has('all') ? 'all' : id;
  frame.src = '../../viewer.html?gen=studio&style=city&time=0.39&exag=1&dof=off&studio='+mode;
  const d = await new Promise(resolve => {
    const timer = setInterval(() => {
      const d = frame.contentWindow.__diorama;
      if (d?.ready) { clearInterval(timer); resolve(d); }
    },100);
  });
  status.textContent = '';
  d.clean(true);
  d.setTraffic(false);
  view.onchange = () => { aim(view.selectedIndex); d.renderNow(); };
  window.studio = {d, aim};
  if (!params.has('capture')) view.onchange();
}
main().catch(error => { status.textContent = String(error); console.error(error); });
