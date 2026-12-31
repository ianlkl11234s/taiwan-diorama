// Replay on a fresh Worker pack, never on a renderer's already edited blds array.
import {audit} from '../audit.js';

export function replay(pack, bundle, current) {
  for(const key of ['data','generator','quality']) {
    if(!current?.[key] || bundle[key]!==current[key]) throw Error('Stale '+key);
  }
  if(!pack.meta.name || bundle.frame!==pack.meta.name) throw Error('Wrong frame');
  const safe=new Map(audit(pack).overlays.map(e=>[e.index,e]));
  const updates=new Map();
  for(const edit of bundle.edits) {
    const verified=safe.get(edit.index);
    if(!verified || !verified.id || updates.has(edit.index) ||
       ['id','index','type','src','at','from','to'].some(k=>JSON.stringify(edit[k])!==JSON.stringify(verified[k]))) {
      throw Error('Unverified correction at '+edit.index);
    }
    updates.set(edit.index,verified.to);
  }
  return {...pack,buildings:pack.buildings.map((b,i)=>updates.has(i)?{...b,rings:updates.get(i)}:b)};
}
