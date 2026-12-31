import {replay} from './replay.js';
import {audit} from '../audit.js';
import {polyArea} from '../../../web/gen/geom.js';

export function check(version,bundle){
  const pack=document.querySelector('#lab').contentWindow.__last;
  const after=replay(pack,bundle,version);
  const count=pack.buildings.length;
  if(count!==after.buildings.length) throw Error('Changed inventory');
  let removed=0;
  for(const edit of bundle.edits){
    const b=after.buildings[edit.index],old=pack.buildings[edit.index];
    const delta=polyArea(old.rings)-polyArea(b.rings);
    if(b.h!==old.h || !(polyArea(b.rings)>0 && delta>0) ||
       JSON.stringify(old.rings)!==JSON.stringify(edit.from)) throw Error('Mutation or area mismatch');
    removed+=delta;
  }
  const post=audit(after);
  const residual=post.issues.filter(i=>bundle.edits.some(e=>e.index===i.index&&e.type===i.type));
  return {frame:bundle.frame,count,applied:bundle.edits.length,
    reducedM2:Math.round(removed*100)/100,residual:residual.length,remainingPatches:post.overlays.length};
}
