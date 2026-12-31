const altered=updated.buildings.slice();
for(const e of selection.bundle.edits){
  const i=blds.indexOf(sceneRefs.get(e.index));
  const rings=bevel(e,altered[i].rings);
  const target=window.parent.__sceneInput.proposals.find(t=>t.original===e.index);
  if(rings===altered[i].rings || target.id!==e.id || JSON.stringify(rings)!==JSON.stringify(target.rings))
    throw Error('Unverified bevel '+e.index);
  altered[i]={...altered[i],rings};
}
const pair=[assemble(updated),assemble({...updated,buildings:altered})];
