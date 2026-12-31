import { SphereGeometry } from 'three';
import { row, steps, windows, sides } from '../kit.js';
import { cream, glass, stone, zinc, jade } from '../palette.js';

export default function museum(s) {
  s.box(stone,0,1,0,90,2,15.6);
  s.box(cream,0,7,0,88,10,14.9);
  s.box(zinc,0,12,0,89,.65,15.4);
  s.box(cream,0,8.4,0,22,16.8,21);
  for(const sign of sides) {
    for(const y of [4,9.1]) windows(s,27,85,y,7.45*sign,3.5,1.76);
    for (const y of [2.1,6.2,11.8]) s.box(stone,0,y,sign*7.55,89,.42,.58);
    const x=sign*38;
    s.box(cream,x,7,0,13,13,20);
    s.box(stone,x,13.55,0,13.8,.55,20.8);
    for (const dir of sides) {
      for (const u of [-4,0,4]) s.box(glass,x+u,7.34,10*dir,1.9,7,.26);
      row(4,11,u=>s.box(stone,x+u,7,10.1*dir,.74,10,.62));
      row(4,16,z=>s.box(glass,sign*44.55,7,z,.25,7,2.3));
    }
    row(5,15,u=>s.box(glass,u,8.8,10.6*sign,2.2,10,.35));
    row(8,18,u=>{
      s.cyl(cream,u,8.3,sign*13.6,.64,11.7,12,.8);
      for(const y of [2.9,14]) s.box(stone,u,y,sign*13.6,1.84,.72,1.84);
    });
    s.box(cream,0,15,sign*12.6,21,1.7,6);
    s.face(stone,[-10.5,15.8,15.5*sign],[10.5,15.8,15.5*sign],[0,20.1,15.5*sign]);
    for(const side of sides)
      s.face(zinc,[side*11,15.8,16*sign],[0,20.3,16*sign],[0,20.3,6*sign],[side*11,15.8,6*sign]);
  }
  steps(s,20,14,2.55,8,.45);
  s.cyl(stone,0,19.3,0,8.25,5,24);
  for(let i=0;i<20;i++) {
    const a=i*Math.PI/10;
    s.box(glass,8.25*Math.sin(a),19.7,8.25*Math.cos(a),1.37,3,.17).rotation.y=a;
  }
  s.cyl(cream,0,22,0,8.78,.68,32);
  s.mesh(new SphereGeometry(8.44,32,10,0,Math.PI*2,0,Math.PI/2),jade,0,22,0);
  s.cyl(stone,0,30.52,0,.74,1.2);
}
