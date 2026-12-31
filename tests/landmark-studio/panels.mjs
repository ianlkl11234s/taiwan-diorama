import assert from 'node:assert/strict';
import { place } from '../../web/places/kit.js';
import { drawPanels } from '../../web/places/landmark-studio/panels.js';
import sites from '../../web/places/landmark-studio/sites.json' with {type:'json'};

for(const [id,row] of Object.entries(sites)) {
  const {default:build}=await import('../../web/places/landmark-studio/models/'+id+'.js');
  const plain=s=>build(s,row);
  const grouped=s=>drawPanels(s,plain);
  const [a,b]=[plain,grouped].map(build=>place({build}).create({night:true}).group.children);
  assert.equal(a.length,b.length,id);
  a.forEach((mesh,index)=>{
    const other=b[index];
    assert.equal(mesh.material.color.getHex(),other.material.color.getHex(),id);
    for(const key of ['position','normal']){
      const arr=m=>m.geometry.attributes[key].array;
      assert(Buffer.from(arr(mesh).buffer).equals(Buffer.from(arr(other).buffer)),id+' '+key);
    }
  });
}
console.log('Original and grouped meshes have identical material order, positions and normals');
