import {replay} from '../review/replay.js';
import {audit} from '../audit.js';
import {replaySupported} from './fit.js';
import {polyArea} from '../../../web/gen/geom.js';

export function verify(current,baseline,extra) {
  const pack=document.querySelector('#lab').contentWindow.__last;
  const first=replay(pack,baseline,current);
  const after=replaySupported(first,extra,current);
  const targets=new Map([...baseline.edits,...extra.edits].map(e=>[e.index,e]));
  if (targets.size!==baseline.edits.length+extra.edits.length ||
      pack.buildings.length!==after.buildings.length || pack.features!==after.features)
    throw Error('Dependency or inventory changed');
  for (const [i,b] of pack.buildings.entries()) {
    const result=after.buildings[i], change=targets.get(i);
    if (!change && b!==result) throw Error('Unexpected change');
    if (change && (b.h!==result.h || b.on!==result.on || !(polyArea(result.rings)<polyArea(b.rings)) ||
      JSON.stringify(change.from)!==JSON.stringify(b.rings))) throw Error('Replay mismatch');
  }
  const post=audit(after);
  if (post.issues.some(r=>targets.has(r.index) && r.type===(targets.get(r.index).type??'roof')))
    throw Error('Unresolved correction');
  return {frame:pack.meta.name,baseline:baseline.edits.length,extra:extra.edits.length,
    remainingRoofs:post.issues.filter(r=>r.type==='roof').length,remainingEdits:post.overlays.length};
}
