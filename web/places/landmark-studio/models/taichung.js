import { frame } from '../../kit.js';
import { hip, roofPanel, arcade, windows, row, sides } from '../kit.js';
import { brick, slate, cream, glass } from '../palette.js';

export default function taichung(s) {
  const f=frame(s,0,4.85,0);
  f.box(brick,0,4,0,55,8,11.6);
  hip(f,slate,0,8,0,56,13,3.4,0,0);
  for (const sign of sides) {
    windows(f,18,51,4,sign*5.83,5.5,1.85);
    arcade(f,16,54,0,sign*6.3,1.37,4.6);
    for(const y of [1.13,6.02,7.73])f.box(cream,0,y,sign*6.38,55,.32,.57);
  }
  for(const x of [-22,0,22]) {
    const wing=frame(s,x,7.11,0);
    wing.box(brick,0,5,0,10.9,10,16.4);
    for (const sign of sides) {
      wing.face(brick,[-5.45,10,sign*8.2],[5.45,10,sign*8.2],[0,14,sign*8.2]);
      roofPanel(wing,slate,[6*sign,10,-8.7],[0,14,-8.7],[0,14,8.7],[sign*6,10,8.7]);
      for (const dir of sides) {
        wing.rod(cream,[sign*6,10,dir*8.71],[0,14,dir*8.71],.29);
        wing.box(cream,sign*5,5,dir*8.34,.67,10,.61);
      }
      windows(wing,3,6,4.14,8.26*sign,6.6,2.06);
      arcade(wing,3,9,0,8.58*sign,1.19,5.6);
      row(3,6,dx=>wing.box(glass,dx,8.86,8.24*sign,1.5,1.44,.35));
      wing.box(cream,0,10,8.51*sign,11,.57,.75);
    }
  }
  f.box(cream,0,14,0,4.9,7,4.9);
  for(const sign of sides) {
    f.cyl(slate,0,15.45,2.56*sign,1.33,.3,20).rotation.x=Math.PI/2;
    f.cyl(cream,0,15.45,2.74*sign,1.15,.12,20).rotation.x=Math.PI/2;
    f.box(slate,.31,15.45,2.84*sign,.81,.14,.11);
    f.box(slate,0,15.8,2.84*sign,.13,.8,.11);
  }
  f.cyl(slate,0,19.29,0,.51,3.61,4,4.18).rotation.y=Math.PI/4;
}
