import { roofPanel } from '../kit.js';
import { slab } from '../../kit.js';
import { stone, zinc, cream, glass, slate, brick } from '../palette.js';

export default function archaeology(s) {
  // Gallery wall sweeps through a series of progressively taller bays.
  const p=(i,r,y)=>[8+r*Math.sin(-1.47+i*.094),y,12-r*Math.cos(-1.47+i*.094)];
  for(let i=0;i<24;i++) {
    const q=(j,r)=>p(j,r,9+j*.37);
    roofPanel(s,zinc,q(i,41),q(i+1,41),q(i+1,18),q(i,18));
    for(const r of [18,41]) {
      s.face(stone,p(i,r,0),p(i+1,r,0),q(i+1,r),q(i,r));
      const v=r+(r===18?-.13:.13);
      s.face(glass,p(i,v,4),p(i+1,v,4),p(i+1,v,7),p(i,v,7));
      s.rod(cream,p(i,v,3.6),q(i,v),.19);
    }
  }
  for(const i of [0,24]) s.face(zinc,p(i,18,0),p(i,41,0),p(i,41,9+i*.37),p(i,18,9+i*.37));
  slab(s,stone,[[-44,-14],[-25,34],[-6,29],[6,6],[-23,-18]],0,6);
  // Sloping promenade overlooking the court.
  for(let i=0;i<23;i++){
    const h=1+i*.59;
    s.box(cream,-22,h/2,31-1.93*i,12,h,1.95);
  }
  s.cyl(brick,15,10.66,12,11,20,20,4).rotation.z=-.23;
  s.cyl(glass,17.4,20.48,12,9,.5,20).rotation.z=-.23;
  s.box(slate,27,5.2,12,13,10.4,32).rotation.y=-.32;
}
