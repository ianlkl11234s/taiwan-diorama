import { lantern, steps } from './kit.js';
import { white, cream, slate, stone, glass } from './palette.js';

// The beam belongs to createCoastal. Keep its focal plane at H - 2.2.
export function tower(s,h,r,foot,top,cap,bands,windows,shortEntry=false) {
  const deck=h-4.3;
  const radius=y=>r+(foot-r)*(1-y/deck);
  s.cyl(white,0,deck/2,0,r,deck,28,foot);
  s.cyl(stone,0,.32,0,foot+.22,.64,28);
  for(const y of bands) s.cyl(cream,0,y,0,radius(y)+.11,.2,28);
  for(let k=0;k<windows;k++) {
    const y=4+k*(deck-5)/windows, a=k*Math.PI*.5;
    const at=(c,dy,w,b,off)=>s.box(c,Math.sin(a)*(radius(y)+off),y+dy,Math.cos(a)*(radius(y)+off),w,b,.14).rotation.y=a;
    at(glass,0,.53,1.08,0);
    at(stone,-.59,.78,.14,.06);
  }
  s.cyl(white,0,deck-.43,0,r+.65,.92,28,r-.09);
  s.cyl(cream,0,deck+.07,0,r+.83,.32,28);
  const point=(i,y)=>[(r+.68)*Math.cos(i*Math.PI/8),deck+y,(r+.68)*Math.sin(i*Math.PI/8)];
  for(let i=0;i<16;i++) {
    s.rod(slate,point(i,.2),point(i,1.15),.047);
    s.rod(slate,point(i,1.15),point(i+1,1.15),.057);
  }
  s.cyl(white,0,deck+.74,0,top+.14,1.25,20);
  lantern(s,deck+1.3,top,1.6);
  s.cyl(cap,0,h-1.32,0,top+.23,.25,20);
  s.cyl(cap,0,h-.85,0,top*.45,.78,20,top+.12);
  s.cyl(cap,0,h-.35,0,.14,.7,10,.35);
  if (!shortEntry) steps(s,1.9,foot+.34,.44,3,.27);
}
