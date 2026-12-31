import { frame } from '../../kit.js';
import { arcade,hip,windows,sides } from '../kit.js';
import { brick, cream, stone, slate, glass } from '../palette.js';

export default function redhouse(s) {
  for(const [x,w,angle] of [[-45,69,0],[-57,46,Math.PI/2]]){
    const wing=frame(s,x,0,angle);
    wing.box(brick,0,3.98,0,w,7.96,8.8);
    hip(wing,slate,0,8,0,w+.5,9.3,2.3,0,0);
    for(const sign of sides){
      windows(wing,Math.round(w/4),w-3,4.08,4.43*sign,5,2.19);
      wing.box(cream,0,7.82,sign*4.44,w,.41,.46);
    }
  }
  s.cyl(brick,0,6,0,12,12,8).rotation.y=Math.PI/8;
  s.cyl(slate,0,13.7,0,3,3.4,8,12.46).rotation.y=Math.PI/8;
  s.cyl(stone,0,15.74,0,2.79,.74,8);
  s.cyl(slate,0,16.4,0,.35,.88,8,3.21);
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4, f=frame(s,0,0,a);
    for(const y of [5.35,11.63])f.box(cream,0,y,11.19,9.47,.46,.42);
    f.face(brick,[-3.5,12,11.18],[3.5,12,11.18],[0,14.77,11.18]);
    f.cyl(glass,0,12.82,11.23,.48,.22,12).rotation.x=Math.PI/2;
    for(const sign of sides)f.rod(cream,[3.5*sign,12,11.2],[0,14.77,11.2],.14);
    if(i===6) continue;
    windows(f,3,5.82,8.32,11.11,4,1.6);
    windows(f,3,5.82,2.37,11.12,4.65,2.26);
    arcade(f,3,8.88,0,11.36,1.14,3.52,brick);
  }
}
