import { hip, sides, vault, row } from '../kit.js';
import { stone, cream, brick, terracotta, slate } from '../palette.js';

export default function northGate(s) {
  vault(s,0,2.7,0,2.1,10.6,stone);
  for(const sign of sides) {
    s.box(stone,sign*4.75,2.7,0,5.3,5.4,10.6);
    row(7,13.4,x=>s.box(cream,x,6.23,sign*5.24,1.5,.75,.52));
    row(3,5,z=>s.box(cream,sign*7.2,6.23,z,.5,.75,1.8));
    for(const x of [-3.7,0,3.7]) {
      s.box(slate,x,8.2,sign*3.05,1.05,2.4,.26);
      s.box(cream,x,9.46,sign*3.05,1.45,.2,.36);
    }
    s.box(slate,sign*5.76,8.3,0,.16,2.3,1.3);
    s.box(cream,0,5.1,sign*5.36,2.55,.64,.15);
  }
  s.box(cream,0,5.63,0,15,.52,11);
  s.box(brick,0,8.15,0,11.5,4.6,6.1);
  hip(s,terracotta,0,10.38,0,13.8,8.7,2.85,.72,2.4);
}
