import { frame } from '../kit.js';
import { hip, roofPanel, row, sides, windows } from './kit.js';
import { cream, stone, slate, glass, timber } from './palette.js';

export function timberStation(s,w,d,wall,n,hipLength,rise) {
  s.box(stone,0,.21,0,w+.85,.42,d+1.26);
  s.box(wall,0,2.26,0,w,3.88,d);
  hip(s,slate,0,4.2,0,w+1.2,d+1.5,rise,0,hipLength);
  for(const sign of sides){
    const z=sign*d/2;
    windows(s,n,w*(1-1/n),2.24,z,2.15,.65*w/n);
    for(const y of [1,2.75,3.49,4.08])s.box(timber,0,y,z,w+.35,.16,.4);
    row(n+1,w,x=>s.box(timber,x,2.22,z,.19,3.85,.42));
    s.box(glass,0,1.85,z,2.23,3,.39);
    s.box(cream,0,3.65,z*1.04,1.64,.52,.38);
    const side=frame(s,sign*w/2,0,sign*Math.PI/2);
    windows(side,3,d*.64,2.36,.04,1.92,d*.2);
    if(!hipLength) for(const dir of sides){
      side.rod(timber,[0,4.25,.62],[dir*(d*.5+.75),4.25,.62],.12);
      side.rod(timber,[0,4.2+rise,.62],[dir*(d*.5+.75),4.2,.62],.13);
      side.rod(timber,[0,4.2,.62],[dir*d*.2,4.2+rise*.6,.62],.09);
    }
  }
}

export function canopy(s,w,z,n,depth=2) {
  const sign=Math.sign(z);
  const lip=z+sign*depth;
  s.box(slate,0,3.72,z+sign*depth/2,w,.25,depth+.35).rotation.x=sign*.12;
  row(n,w-.65,x=>{
    s.box(timber,x,1.78,lip,.19,3.56,.19);
    s.rod(cream,[x,2.65,lip],[x,3.78,z],.085);
    s.box(stone,x,.36,lip,.32,.72,.32);
  });
}

export function porch(s,w,y,z,h) {
  s.box(cream,0,y,z,w,.28,3.2);
  for(const sign of sides) {
    const a=[0,y+h,z+1.76], b=[sign*w/2,y,z+1.76];
    s.face(cream,a,b,[0,y,z+1.76]);
    roofPanel(s,slate,a,b,[b[0],y,z-2.8],[0,y+h,z-2.8]);
    s.rod(timber,a,b,.17);
    s.rod(timber,[0,y,z+1.79],[sign*w/4,y+h/2,z+1.79],.09);
    s.box(timber,sign*(w/2-.45),y/2,z+1.46,.27,y,.27);
  }
  s.rod(timber,[0,y,z+1.82],[0,y+h,z+1.82],.13);
}
