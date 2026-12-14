import { pointInPoly } from '../../web/geometry.js';

function segmentDistance(x,y,a,b) {
  const dx=b[0]-a[0], dy=b[1]-a[1];
  const t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1)));
  return Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy);
}
export function waterStats(water, points) {
  let min=Infinity, closest, submerged=0;
  const bounds=water.map(({rings})=>{
    const xs=rings[0].map(p=>p[0]),ys=rings[0].map(p=>p[1]);
    return {rings,x0:Math.min(...xs),x1:Math.max(...xs),y0:Math.min(...ys),y1:Math.max(...ys)};
  });
  for (const [x,y] of points) {
    for (const {rings,x0,x1,y0,y1} of bounds) {
      if (x<x0-min || x>x1+min || y<y0-min || y>y1+min) continue;
      if (pointInPoly(x,y,rings)) submerged++;
      for (const ring of rings) for(let i=0;i<ring.length;i++) {
        const distance=segmentDistance(x,y,ring[i],ring[(i+1)%ring.length]);
        if (distance<min) { min=distance; closest=[x,y]; }
      }
    }
  }
  return {min,closest,submerged};
}
