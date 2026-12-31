import { cream, zinc, slate, glass, stone } from '../palette.js';
import { steps } from '../kit.js';
export default function observatory(s) {
  s.cyl(stone,0,.36,0,9,.72,18);
  s.cyl(cream,0,2.67,0,8.5,4.14,18);
  s.cyl(zinc,0,6.05,0,2.2,2.83,18,9.47);
  s.cyl(cream,0,10.7,0,1.78,9,16,2.27);
  s.cyl(slate,0,14.85,0,2.28,.45,16);
  s.cyl(cream,0,15.7,0,1.87,1.57,16);
  s.cyl(zinc,0,16.95,0,.73,1,16,2.14);
  s.cyl(slate,0,17.48,0,.07,1,8);
  for(let i=0;i<18;i++){
    const a=(i+.5)*Math.PI/9;
    const pane=(r,y,w,h,c)=>s.box(c,r*Math.sin(a),y,r*Math.cos(a),w,h,.13).rotation.y=a;
    pane(8.39,2.59,1.39,2.52,glass);
    pane(8.47,1.27,1.66,.16,stone);
    pane(1.84,15.74,.47,1.15,glass);
    if(i%3===0)pane(2.04,10.44,.57,1.72,slate);
  }
  s.box(cream,0,2.55,8.56,2.87,4.1,1.65);
  s.box(slate,0,2.16,9.41,1.7,3,.15);
  steps(s,2.6,9.35,.67,3);
}
