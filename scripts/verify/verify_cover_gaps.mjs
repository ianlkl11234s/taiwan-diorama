import assert from 'node:assert/strict';
import { largestGaps } from './cover-gaps.mjs';
const model=[0,0,0,80, 0,0,80,80, 80,80,80,0];
const ref=  [0,0,80,1, 80,0,0,1, 1,1,80,0];
// No row wrapping, diagonal connections, unknown pixels or joining opposite signs.
assert.deepEqual(largestGaps(model,ref,4),{
  miss:{cells:1,box:[2,0,3,1]},extra:{cells:2,box:[3,0,4,2]}
});
assert.deepEqual(largestGaps(ref,ref,4),{miss:null,extra:null});
assert.equal(largestGaps(new Uint8Array(25600),new Uint8Array(25600).fill(80)).miss.cells,25600);
assert.throws(()=>largestGaps([80],[],1));
console.log('Cover gap checks passed');
