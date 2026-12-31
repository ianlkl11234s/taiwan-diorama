import {HeightGrid,buildSurface,buildingGeometry} from '../../web/geometry.js';
export async function readPack(key,read) {
  const [meta,blds,water,roads,landuse,feats,hBuf,tBuf]=await Promise.all(
    ['meta','buildings','water','roads','landuse','features','height','trees'].map(async name=>{
      const binary=['height','trees'].includes(name);
      const bytes=await read(key+'/'+name+(binary?'.f32':'.json'));
      return binary?bytes:JSON.parse(new TextDecoder().decode(bytes));
    }));
  const half=meta.size_m/2, base=meta.base_m||0;
  const grid=new HeightGrid(meta,hBuf);
  if(base)for(let i=0;i<grid.data.length;i++)grid.data[i]-=base;
  for(const w of water) if(w.level!=null){w.level-=base;w.bottom-=base;}
  const sea=meta.sea ? (meta.sea.level_m||0)-base:null;
  const surf=buildSurface(grid,half,256,water,sea,null,roads,blds);
  return {meta,half,surf,sea,water,roads,landuse,trees:new Float32Array(tBuf),blds,bldGeo:buildingGeometry(blds,surf,feats)};
}
