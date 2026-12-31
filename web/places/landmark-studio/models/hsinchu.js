import { hip, row, sides, arcade, windows } from '../kit.js';
import { stone, cream, slate, jade, glass } from '../palette.js';

export default function hsinchu(s) {
  s.box(stone,0,4,0,137,8,13);
  s.box(cream,0,7.91,0,137,.55,13.8);
  for(const sign of sides) {
    windows(s,35,133,4,6.53*sign,5.81,2.52);
    row(36,134,x=>s.box(cream,x,3.8,sign*6.65,.5,7.6,.43));
    s.box(slate,0,4.86,6.9*sign,134,.33,2.61);
    const x=sign*60;
    s.box(stone,x,4.6,0,13,9.2,14.3);
    hip(s,jade,x,9.2,0,14.6,15.4,3.4,0,6);
    for(const dx of [-4,0,4])s.box(glass,x+dx,4.68,7.18,2.33,5.4,.28);
  }
  s.box(stone,0,6.48,0,35,12.96,14.5);
  hip(s,jade,0,13,0,37,16.3,4,0,6);
  for (const sign of sides){
    windows(s,7,29,6.32,sign*7.32,9,3.08);
    arcade(s,7,32,0,sign*7.88,1.82,7.35);
    s.box(cream,0,11.66,sign*7.61,36,.6,1.11);
  }
  s.box(stone,0,15,4,6.2,11,6.2);
  s.box(cream,0,20.37,4,7,.5,7);
  s.cyl(cream,0,17.36,7.23,2.14,.4,24).rotation.x=Math.PI/2;
  s.box(slate,.48,17.36,7.5,1.13,.17,.19);
  s.box(slate,0,18,7.5,.15,1.36,.16);
  s.cyl(jade,0,22.7,4,.82,4.36,8,4.29);
  s.cyl(slate,0,25,4,.09,1.74,8,.36);
}
