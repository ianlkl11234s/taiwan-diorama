// Preflight only. Use live Worker roads and heights, without drawing the scene.
import {tmerc} from '../../../web/gen/geom.js';
import {HeightGrid} from '../../../web/geometry.js';
import {loadCampuses,settleCampus} from '../../../web/campuses.js';
import {applyHouses,loadSettlements} from '../../../web/settlements.js';
import {fitRoads,clearStreets} from '../../../web/road-widths.js';
import {link} from './link.js';

export async function screen(current,bundle) {
  const pack=structuredClone(document.querySelector('#lab').contentWindow.__last);
  const {buildings,roads,features,meta}=pack, half=meta.size_m/2;
  const project=tmerc(meta.center.lon,meta.center.lat).fwd;
  const grid=new HeightGrid(meta,pack.height);
  const targets=bundle.edits.map(e=>({
    resolve:link(pack,{...bundle,edits:[e]},current),
    host:buildings[e.parent],roof:buildings[e.index],edit:e
  }));
  const towns=await loadSettlements({project,half});
  const campuses=await loadCampuses({project,half});
  if(campuses.length){
    const plan=settleCampus(campuses,buildings,{half,inside:(x,y)=>Math.max(Math.abs(x),Math.abs(y))<half-.5});
    applyHouses(buildings,features,plan);
    features.tanks=features.tanks.filter(t=>!buildings[t[4]].hip);
  }
  fitRoads(roads,buildings,(x,y)=>grid.bicubic(x,y));
  clearStreets(buildings,roads,features.tanks);
  return targets.map(({resolve,host,roof,edit})=>{
    let reason='unchanged';
    if(!buildings.includes(host) || !buildings.includes(roof)) reason='replaced';
    else if(towns.length) reason='settlement-review';
    else if(JSON.stringify(host.rings)!==JSON.stringify(edit.base)) reason='base';
    else if(JSON.stringify(roof.rings)!==JSON.stringify(edit.from)) reason='addition';
    else {
      try { resolve(pack); }
      catch (err) {
        if (!err.message.startsWith('Unverified correction')) throw err;
        reason='other-change';
      }
    }
    return {frame:meta.name,index:edit.index,id:edit.id,reason};
  });
}
