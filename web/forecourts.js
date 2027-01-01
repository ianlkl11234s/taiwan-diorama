// Inferred paving only. Surface mask channels for roads, trails and water are untouched.
import { inRing } from './gen/geom.js';

const streets = new Set(['footway','pedestrian','path','living_street','residential','unclassified','service','tertiary','secondary','primary','steps','cycleway']);
const pedestrian = new Set(['footway','pedestrian','path','steps']);
const publicUse = /museum|temple|church|library|school|station|civic|hospital|hotel|market|mall|government|college|theatre|university|office|attraction/;

function streetGrid(roads) {
  const bins = new Map(), key = (x,y) => Math.floor(x/40)*65536+Math.floor(y/40);
  for (const r of roads) {
    if (!streets.has(r.c) || r.bridge || r.tunnel || r.layer > 0 || !r.pts) continue;
    for (let i=1;i<r.pts.length;i++) {
      const [x,y]=r.pts[i-1], [u,v]=r.pts[i], dx=u-x, dy=v-y, d=dx*dx+dy*dy;
      if (d<.1) continue;
      const seg={x,y,dx,dy,d,w:(r.w||3)/2,foot:pedestrian.has(r.c)};
      const steps=Math.ceil(Math.sqrt(d)/18);
      let prev;
      for(let j=0;j<=steps;j++){
        const k=key(x+dx*j/steps,y+dy*j/steps);
        if(k===prev) continue;
        if(!bins.has(k)) bins.set(k,[]);
        bins.get(k).push(seg); prev=k;
      }
    }
  }
  return (x,y,rad,visit)=>{
    const k=key(x,y);
    for(let a=-rad;a<=rad;a++) for(let b=-rad;b<=rad;b++){
      const bin=bins.get(k+a*65536+b);
      if(bin) for(const s of bin) visit(s);
    }
  };
}

export function approaches(ring,near,major,clear,other=null,civic=false,axis=null) {
  const best=[];
  for (let i=0;i<ring.length;i++) {
    const [x,y]=ring[i], [u,v]=ring[(i+1)%ring.length];
    const w=Math.hypot(u-x,v-y);
    if(w<3.2 || (axis && Math.abs((u-x)*axis[0]+(v-y)*axis[1])>.25*w)) continue;
    const a=(u+x)/2,b=(v+y)/2;
    if(other && Math.hypot(a-other.a,b-other.b)<10)continue;
    near(a,b,major?2:1,s=>{
      const t=Math.max(0,Math.min(1,((a-s.x)*s.dx+(b-s.y)*s.dy)/s.d));
      let dx=s.x+t*s.dx-a,dy=s.y+t*s.dy-b;
      const l=Math.hypot(dx,dy),d=l-s.w;
      if(d<1 || d>(major?58:12)) return;
      dx/=l;dy/=l;
      if(other && (dx*other.dx+dy*other.dy>.2 || d<7))return;
      const skew=Math.abs((dx*(u-x)+dy*(v-y))/w);
      if(skew>.78 || inRing(a+dx,b+dy,ring)) return;
      const score=d*(1+skew)+(s.foot?-5:0)-Math.min(w,15)*.15;
      if(best.length>=6 && score>=best[5].score) return;
      if(best.some(p=>p.i===i && Math.abs(p.d-d)<.01)) return;
      best.push({a,b,dx,dy,d,w,i,score});
      best.sort((p,q)=>p.score-q.score);
      best.length=Math.min(6,best.length);
    });
  }
  return best.find(p=>{
    const r=civic?2.9:major?2.25:1.45;
    for(let m=.65;m<=p.d+.5;m+=1.15){
      for(const h of [-r,0,r]) if(!clear(p.a+p.dx*m-p.dy*h,p.b+p.dy*m+p.dx*h)) return false;
    }
    return true;
  });
}

export function pave({image,half,roads,blds,courts=[],picker,ground,dry,inside}) {
  const {width:W,data}=image, scale=W/(half*2), near=streetGrid(roads);
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=W;
  const ctx=canvas.getContext('2d');
  ctx.setTransform(scale,0,0,-scale,W/2,W/2);
  ctx.lineJoin='round';
  const count={places:0,paths:0};
  const blocks=courts.flatMap(p=>p.rings);
  function draw(ring,major,index) {
    const civic=index===-1;
    const [x,y]=ring[0],z=ground(x,y);
    if(!inside(x,y)||!dry(x,y)) return;
    const clear=(a,b)=>{
      if(!inside(a,b)||!dry(a,b)|| Math.abs(ground(a,b)-z)>1.5+.075*Math.hypot(a-x,b-y)) return false;
      const hit=picker.pick(a,b,0);
      return (hit<0 || hit===index) && !blocks.some(r=>r!==ring&&inRing(a,b,r));
    };
    const site=civic ? courts.find(p=>p.rings.includes(ring)) : null;
    const angle=site?.row.angle*Math.PI/180;
    const axis=['gate','chengen'].includes(site?.id)?[Math.sin(angle),-Math.cos(angle)]:null;
    const approach=approaches(ring,near,major,clear,null,civic,axis);
    if(major){
      ctx.beginPath();
      for(const [u,v] of ring)ctx.lineTo(u,v);
      ctx.closePath();
      if(civic){
        ctx.lineWidth=12;ctx.strokeStyle='#b5b5b5';ctx.stroke();
      }
      ctx.lineWidth=civic?10:5;ctx.strokeStyle='#f8f8f8';ctx.stroke();
      ctx.fillStyle='#ededed';ctx.fill();
      count.places++;
    }
    if(!approach)return;
    paint(approach);
    if(civic){
      const second=approaches(ring,near,true,clear,approach,true,axis);
      if(second)paint(second);
    }
    function paint({a,b,dx,dy,d,w}){
      ctx.save();
      ctx.transform(dx,dy,-dy,dx,a,b);
      const width=civic?4.8:major?3.4:1.8;
      ctx.fillStyle='#bdbdbd';ctx.fillRect(0,-width/2-.55,d+.45,width+1.1);
      ctx.fillStyle='#fafafa';ctx.fillRect(0,-width/2,d+.45,width);
      const apron=Math.min(w*.8,major?18:4.2), depth=Math.min(d,major?7:2);
      ctx.fillStyle='#dedede';ctx.fillRect(-.4,-apron/2,depth+.4,apron);
      if(major){
        ctx.fillStyle='#b2b2b2';
        for(let t=1;t<depth;t+=1.6)ctx.fillRect(t,-apron/2,.22,apron);
      }
      ctx.restore();count.paths++;
    }
  }

  for(let i=0;i<blds.length;i++){
    const b=blds[i],r=b.rings?.[0];
    if(b.on!==undefined||b.min_h>0||!r||r.length<3)continue;
    const major=!!(b.lm||publicUse.test(b.poi));
    if(!major && (scale<.55||r.length>20||b.h<3||b.h>150))continue;
    draw(r,major,i);
  }
  for(const site of courts)for(const ring of site.rings)draw(ring,true,-1);
  if(count.paths||count.places){
    const ink=ctx.getImageData(0,0,W,W).data;
    // One bit per texel keeps later park plantings off the new walks.
    const walks=image.walks=new Uint8Array(Math.ceil(W*W/8));
    for(let j=0;j<data.length;j+=4){
      if(!ink[j+3] || data[j]>20 || data[j+3]>0)continue;
      const x=((j/4)%W+.5)/scale-half,y=half-(Math.floor(j/4/W)+.5)/scale;
      if(!inside(x,y)||!dry(x,y))continue;
      const opacity=ink[j+3]/255;
      if(opacity>.5)walks[j>>5]|=1<<((j>>2)&7);
      data[j+2]=data[j+2]*(1-opacity)+ink[j]*opacity;
    }
  }
  return count;
}
