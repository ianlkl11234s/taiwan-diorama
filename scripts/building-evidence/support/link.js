import {replaySupported} from './fit.js';

// Capture identities before settlement/campus replacement. A surviving object may
// change array index. A lookalike replacement with the same feature ID is unsafe.
export function link(pack,bundle,current) {
  const frozen=structuredClone(bundle);
  replaySupported(pack,frozen,current);
  const links=frozen.edits.map(e=>({roof:pack.buildings[e.index],host:pack.buildings[e.parent]}));
  return (scene,reserved)=>{
    const positions=new Map(scene.buildings.map((b,i)=>[b,i]));
    const edits=frozen.edits.map((e,k)=>{
      const {roof,host}=links[k];
      const index=positions.get(roof),parent=positions.get(host);
      if(index===undefined || parent===undefined || roof.on!==parent) throw Error('Replaced attachment '+e.index);
      return {...e,index,parent,tanks:e.tanks.map(t=>t.with(4,index))};
    });
    const result=replaySupported(scene,{...frozen,edits},current,reserved);
    return edits.map(({index})=>({index,rings:result.buildings[index].rings}));
  };
}
