import { red, ochre, stone, cream, glass } from '../palette.js';

export default function pagoda(s) {
  s.cyl(stone,0,1,0,5,2,12,5.65);
  for(let k=0;k<9;k++) {
    const r=4.34-.192*k, y=2+4.37*k;
    s.cyl(red,0,y+1.8,0,r,3.65,8);
    s.cyl(cream,0,y+.18,0,r+.17,.32,8);
    s.cyl(ochre,0,y+3.86,0,k===8?.4:r-.22,1.17,8,r+1.17);
    for(let i=0;i<8;i++) {
      const a=Math.PI*i/4, theta=a+Math.PI/8;
      const p=(t,d,h)=>[d*Math.sin(t),y+h,d*Math.cos(t)];
      s.box(glass,...p(theta,.927*r,1.75),r*.37,2.18,.14).rotation.y=theta;
      s.box(red,...p(a,r,1.72),.35,3.4,.35);
      s.rod(ochre,p(a,r-.24,4.33),p(a,r+1.43,3.83),.11);
    }
  }
  s.cyl(ochre,0,43.65,0,.07,4.7,10,.55);
  for(let k=0;k<4;k++) s.cyl(ochre,0,42+k*.65,0,.85-k*.14,.28,10);
}
