import { place, frame } from '../kit.js';
import { drawPanels } from './panels.js';
import { cream, stone, slate, glass, timber, red } from './palette.js';

export function makeSite(row, build, loadMs=0) {
  const site = place({
    center: row.center, span: Math.max(...row.size)*2, outlines: row.outlines,
    share: .48, build: s => drawPanels(s, panels=>build(panels,row)),
  });
  return { ...site, create(options) {
    const start = performance.now();
    const obj = site.create(options);
    obj.group.rotation.y = row.angle*Math.PI/180;
    // Fit the entrance steps and projecting porches inside narrow street setbacks.
    if (row.depthScale) obj.group.scale.z = row.depthScale;
    if (row.widthScale) obj.group.scale.x = row.widthScale;
    if (row.shiftX) obj.group.translateX(row.shiftX);
    if (row.shiftZ) obj.group.translateZ(row.shiftZ);
    obj.group.userData.studio = {loadMs, buildMs:performance.now()-start};
    return obj;
  }};
}

export const sides = [-1,1];
export function row(n, span, fn) {
  for (let i=0;i<n;i++) fn(span*(i/(n-1)-.5),i);
}

export function steps(s,w,z,h,n=5,depth=.42) {
  for (let i=0;i<n;i++) {
    const y=h*(1-i/n);
    s.box(stone,0,y/2,z+(i+.5)*depth,w,y,depth+.01);
  }
}

export function windows(s,n,w,y,z,h,pane,c=glass) {
  row(n,w,x=>s.box(c,x,y,z,pane,h,.14));
}

// Build a vaulted passage. Extrude the two spandrels, leaving a real opening.
export function vault(s,x,y,z,r,depth,wall,trim=cream) {
  for (let i=0;i<12;i++) {
    const p=(k,v,rad=r)=>[x+rad*Math.cos(k*Math.PI/12),y+rad*Math.sin(k*Math.PI/12),z+v];
    const a=p(i,-depth/2), b=p(i+1,-depth/2);
    s.face(wall,a,b,p(i+1,depth/2),p(i,depth/2));
    for (const sign of sides) {
      const v=sign*depth/2;
      s.face(wall,p(i,v),p(i+1,v),[b[0],y+r*1.25,z+v],[a[0],y+r*1.25,z+v]);
      const lip=v+sign*.035;
      s.face(trim,p(i,lip),p(i+1,lip),p(i+1,lip,1.14*r),p(i,lip,1.14*r));
    }
  }
}

export function arcade(s,n,w,y,z,r,h,c=cream) {
  const pitch=w/n;
  for (let i=0;i<=n;i++) {
    const x=i*pitch-w/2;
    s.box(c,x,y+(h+r*1.25)/2,z,pitch-2*r,h+r*1.25,.5);
    if (i<n) vault(s,x+pitch/2,y+h,z,r,.5,c,stone);
  }
  s.box(c,0,y+h+1.25*r,z,w+.65,.3,.74);
}

// Keep both slopes facing upwards so shadow bias works on the far side too.
export function roofPanel(s, color, ...points) {
  const [a,b,c] = points;
  const ny = (b[2]-a[2])*(c[0]-a[0]) - (b[0]-a[0])*(c[2]-a[2]);
  return s.face(color,...(ny < 0 ? points.reverse() : points));
}

// Pitched, swept eaves. Return the ridge ends in towards the centre.
export function hip(s,c,x,y,z,w,d,h,lift=0,cut=Math.min(w*.4,d*.38)) {
  frame({rod:s.rod,face:(...args)=>roofPanel(s,...args)},0,0,0).roof(c,x,y,z,w,d,h,{hip:cut,sweep:lift,wall:cream});
  const n=lift ? 6 : 1;
  for(const side of sides) {
    const e=t=>[x+w*(t-.5),y+lift*.45*Math.abs(2*t-1)**2.4,z+side*d/2];
    const drop=([a,b,v])=>[a,b-Math.min(.6,w*.018),v];
    for(let i=0;i<n;i++) {
      const a=e(i/n), b=e((i+1)/n);
      s.face(c,a,b,drop(b),drop(a));
    }
    if (lift) {
      const ridge=[x+side*(w/2-cut),y+h+lift,z];
      for (const k of sides) s.rod(c,ridge,[x+side*w/2,y+lift*.45,z+k*d/2],w*.006);
    }
  }
}

export function hall(s,w,d,y,h,c,roof,n=7) {
  s.box(c,0,y+h/2,0,w*.85,h,d*.72);
  for(const sign of sides) {
    windows(s,n-1,w*.72,y+h*.47,sign*d*.36,h*.74,w*.56/n);
    row(n,w*.89,x=>s.cyl(red,x,y+h*.5,sign*d*.43,w*.013,h,8));
    s.box(timber,0,y+h-.35,sign*d*.43,w*.98,.7,.6);
  }
  hip(s,roof,0,y+h,0,w,d,w*.16,w*.05);
}

export function lantern(s,y,r,h,n=16) {
  s.cyl(glass,0,y+h/2,0,r,h,n);
  for(let i=0;i<n;i+=2) {
    const a=i*2*Math.PI/n;
    s.box(slate,Math.cos(a)*r,y+h/2,Math.sin(a)*r,.13,h,.13);
  }
}
