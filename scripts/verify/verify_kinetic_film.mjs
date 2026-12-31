// Verify the lossless return to the same pose in the captured frames,
// before video compression or the addition of chapter names.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const root=process.argv[2]||'work/kinetic/frames';
for(let chapter=0;chapter<6;chapter++){
  const hashes=[];
  for(let frame=0;frame<100;frame++){
    const num=String(chapter*100+frame).padStart(4,'0');
    const bytes=fs.readFileSync(root+'/'+num+'.jpg');
    assert.equal(bytes.readUInt16BE(0),0xffd8);
    assert.equal(bytes.readUInt16BE(bytes.length-2),0xffd9);
    hashes.push(createHash('sha256').update(bytes).digest('hex'));
  }
  assert.equal(hashes[0],hashes[99]);
  const unique=new Set(hashes).size;
  assert.ok(unique>=95);
  console.log(chapter+1,unique,'distinct frames, first and last identical');
}
