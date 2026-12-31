import {readFileSync} from 'node:fs';
import {bevel} from './bevel.js';
import {polyArea} from '../../../web/gen/geom.js';

const selected={};
for(const {bundle,targets} of JSON.parse(readFileSync(0,'utf8'))){
  for(const edit of bundle.edits){
    const rings=targets.find(x=>x.original===edit.index)?.rings??edit.to;
    const result=bevel(edit,rings);
    if(result!==rings) (selected[bundle.frame]??=[]).push({
      original:edit.index,id:edit.id,rings:result,removed:polyArea(rings)-polyArea(result)});
  }
}
console.log(JSON.stringify(selected));
