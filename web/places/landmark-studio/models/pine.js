import { frame } from '../../kit.js';
import { arcade,hip,windows,sides } from '../kit.js';
import { cream,stone,slate } from '../palette.js';

export default function pine(s) {
  s.box(cream,-3,4,2,31,8,9);
  s.box(stone,-2,3.74,-9.7,22,7.48,6);
  s.box(cream,-4,3.6,-4,5,7.2,8);
  s.box(cream,18,4,.8,12,8,9);
  hip(s,slate,-2,7.48,-9.7,23,6.8,1.2);
  hip(s,slate,18,8,.8,13,10.4,2.25);
  hip(s,slate,-3,8,3.5,32.8,13.4,2.42);
  for(const y of [0,4]){
    windows(s,9,27,y+1.86,6.51,2.8,1.84);
    windows(s,7,18,y+1.86,-12.72,2.24,1.68);
    windows(s,3,7,y+1.86,5.34,2.47,1.7);
    for(const sign of sides) {
      for(const z of [-1,2,4.6]) s.box(slate,sign>0?24.04:-18.55,y+1.94,z,.18,2,1.34);
    }
    s.box(stone,-3,y+.17,8,31,.34,3.2);
    arcade(frame(s,-3,0,0),9,30.4,y+.3,9.3,1.38,1.87);
  }
}
