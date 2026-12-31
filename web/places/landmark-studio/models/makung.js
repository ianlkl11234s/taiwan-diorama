import { frame } from '../../kit.js';
import { hall,hip,sides } from '../kit.js';
import { brick,cream,red,stone,timber,slate } from '../palette.js';

export default function makung(s) {
  for(const x of sides) {
    const side=frame(s,x*6.04,0,Math.PI/2);
    side.box(brick,0,2.3,0,41,4.6,2.4);
    hip(side,slate,0,4.6,0,41,3.2,1.1,0,1);
  }
  for(const [z,h,d] of [[16,5.1,9],[1,6.1,11],[-15,7.4,11.8]]){
    const f=frame(s,0,z,0);
    hall(f,14,d,.42,h,brick,slate,5);
    f.box(stone,0,.21,0,14,.42,d);
    for(const sign of sides){
      const a=[sign*3.2,h+2.64,0], b=[sign*7,h+4.15,0];
      f.rod(red,a,b,.2);
      f.rod(cream,b,[sign*7.42,h+4.61,0],.12);
    }
    f.box(timber,0,h-.55,d*.45,2.64,.8,.35);
  }
}
