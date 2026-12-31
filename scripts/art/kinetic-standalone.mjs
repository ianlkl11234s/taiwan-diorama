import {createStage,acts} from '../../web/kinetic.js';
import {readPack} from './kinetic-pack.mjs';

async function source(path){
  const raw=Uint8Array.from(atob(window.archive[path]),s=>s.charCodeAt(0));
  const stream=new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}
export async function openPack(canvas,key){
  const data=await readPack(key,source);
  return createStage(canvas,data);
}
export {acts};
import {mountPlayer} from '../../web/kinetic-player.js';
export function start(){
  return mountPlayer(document.getElementById('theatre'),{
    places:[['xiangshan-xinyi','象山・信義'],['jiufen','九份'],['sun-moon-lake','日月潭']],
    load:key=>readPack(key,source)
  });
}
