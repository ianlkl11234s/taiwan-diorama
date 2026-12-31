// Dump actual baked triangle projections in east/north metres, including eaves.
import {Vector3} from 'three';
import {makeSite} from '../../../web/places/landmark-studio/kit.js';
import sites from '../../../web/places/landmark-studio/sites.json' with {type:'json'};

for (const [id,row] of Object.entries(sites)) {
  const {default:draw}=await import('../../../web/places/landmark-studio/models/'+id+'.js');
  const {group}=makeSite(row,draw).create({night:true});
  group.updateMatrixWorld(true);
  const triangles=[];
  group.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const {index,attributes:{position}}=mesh.geometry;
    for(let i=0;i<(index||position).count;i+=3){
      const t=[i,i+1,i+2].map(j=>{
        const v=new Vector3().fromBufferAttribute(position,index?index.getX(j):j).applyMatrix4(mesh.matrixWorld);
        return [v.x,-v.z,v.y];
      });
      triangles.push(t);
    }
  });
  console.log(JSON.stringify({id,triangles}));
}
