// Data stays in work/evidence. Bind once before replacements, then replay all
// approved rows atomically after settlement. Never trust a finished ring alone.
import {link} from '../support/link.js';
import {finish} from './finish.js';

export function bindReviewed(pack,bundle,current,targets=[]) {
  const frozen=structuredClone(bundle);
  const tips=new Map();
  for(const t of structuredClone(targets)){
    const e=frozen.edits.find(e=>e.index===t.original);
    if(!e || tips.has(t.original) || e.id!==t.id ||
        JSON.stringify(finish(e))!==JSON.stringify(t.rings)) throw Error('Invalid tip '+t.original);
    tips.set(e.index,t.rings);
  }
  const resolve=link(pack,frozen,current);
  return (scene,reserved)=>{
    const edits=resolve(scene,reserved);
    const buildings=scene.buildings.slice();
    for(const [k,{index,rings}] of edits.entries()){
      buildings[index]={...buildings[index],rings:structuredClone(tips.get(frozen.edits[k].index)??rings)};
    }
    return {...scene,buildings};
  };
}
