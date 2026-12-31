// Raw Worker projection only. A neighbour can later be replaced or set back.
// Never infer a volume conflict from the 2D result alone.
import {readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {polyArea} from '../../../web/gen/geom.js';
import pc from 'polygon-clipping';
const root='work/evidence/isolated/';
const area=parts=>parts.reduce((a,r)=>a+polyArea(r),0);
const results={};
for(const key of readdirSync(root).filter(k=>/^f\d+-\d+$/.test(k)).sort()){
  const {edit,neighbours}=JSON.parse(readFileSync(root+key+'/intersections.json'));
  const leak=pc.difference(edit.from,edit.to);
  const others=[];
  for(const {i,id,src,h,rings} of neighbours){
    const overlap=area(pc.intersection(leak,rings));
    if(overlap>1e-6) others.push({i,id,src,h,overlap,remaining:area(pc.intersection(edit.to,rings))});
  }
  results[key]={host:edit.id,hostH:edit.hostH,additionH:edit.h,leak:area(leak),others};
}
writeFileSync(root+'areas.json',JSON.stringify(results,null,2)+'\n');
console.log(results);
