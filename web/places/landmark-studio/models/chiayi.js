import { row, sides, windows, steps } from '../kit.js';
import { stone, cream, slate, glass } from '../palette.js';

export default function chiayi(s) {
  s.box(stone,0,.47,0,63,.94,15.4);
  s.box(cream,0,4,0,62,6.3,15);
  for(const sign of sides) {
    windows(s,21,59,3.82,7.54*sign,4.47,1.95);
    s.box(stone,0,6.9,7.6*sign,63,.45,.8);
    row(22,60,x=>s.box(stone,x,3.87,7.63*sign,.39,6.2,.47));
  }
  s.box(cream,0,6,1,22,12,18);
  s.box(slate,0,6.8,10.05,18,9,.3);
  row(9,18,x=>{
    s.box(cream,x,6.5,10.46,.54,11,1.05);
    s.box(stone,x,11.74,10.53,.8,1.72,1.21);
  });
  s.box(glass,0,2.55,10,9,3.9,1.5);
  s.box(cream,0,4.8,10.51,25,.51,4.66);
  s.box(stone,0,12.06,1,22.4,.32,18.36);
  steps(s,16,10.62,.92,4);
}
