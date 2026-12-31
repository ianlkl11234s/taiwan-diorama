import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {replay} from './replay.js';
import {polyArea} from '../../../web/gen/geom.js';
const file=path=>JSON.parse(readFileSync(path));
const {pack,version}=file(0);
const {frames}=file('docs/building-evidence/tc114.json');
const bundle=frames.find(x=>x.frame===pack.meta.name);
const after=replay(pack,bundle,version);
for(const edit of bundle.edits) {
  const a=after.buildings[edit.index],b=pack.buildings[edit.index];
  assert.equal(a.id,edit.id);
  assert.ok(polyArea(a.rings)<polyArea(b.rings));
  assert.equal(a.h,b.h);
  console.log(pack.meta.name,a.id,(polyArea(b.rings)-polyArea(a.rings)).toFixed(1),'m²');
}
assert.throws(()=>replay(after,bundle,version));
