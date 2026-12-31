import { slab } from '../../kit.js';
import { stone, cream, glass, zinc } from '../palette.js';

// World-aligned footprint in site-local east/south metres.
export default function asia(s,row) {
  const a=-row.angle*Math.PI/180;
  const ring=[[23.86,-30.45],[10,33],[-34,-3]].map(([x,z])=>
    [x*Math.cos(a)+z*Math.sin(a),-x*Math.sin(a)+z*Math.cos(a)]);
  for(let i=0;i<3;i++){
    const y=i*4.8;
    const poly=(factor)=>ring.map(([x,z],j)=>{
      const f=(j===i ? .82 : 1)*factor;
      return [x*f,z*f];
    });
    slab(s,stone,poly(1),y,.7);
    slab(s,glass,poly(.76),y+.7,3.68);
    slab(s,cream,poly(1),y+4.38,.42);
    const corners=poly(.95);
    for(let j=0;j<3;j++){
      const [x,z]=corners[j], [u,v]=corners[(j+1)%3];
      const point=(t,h)=>[x+(u-x)*t,y+h,z+(v-z)*t];
      for(let k=0;k<6;k++){
        const t=k/6;
        if(k===i||k===4) s.face(zinc,point(t,.6),point(t+1/6,.6),point(t+1/6,4.4),point(t,4.4));
        else s.rod(cream,point(t,.5),point(t+.06,4.4),.47);
      }
    }
  }
  slab(s,zinc,ring.map(([x,z])=>[x*.5,z*.5]),14.4,.65);
}
