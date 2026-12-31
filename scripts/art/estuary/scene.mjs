import fs from 'node:fs'
import {solarAt,solarDay} from '../../web/solar.js'
const path='../../data/packs/tamsui-estuary/';
const blds=JSON.parse(fs.readFileSync(path+'buildings.json'));
const elev=Float32Array.from(new Float32Array(fs.readFileSync(path+'height.f32').buffer));
const W=1440, H=810, eye=[-480,-10], horizon=414, rad=Math.PI/180, a=49*rad,F=W*.5/Math.tan(29*rad);
const proj=([x,y])=>{x-=eye[0];y-=eye[1];const z=x*Math.sin(a)+y*Math.cos(a), u=(x*Math.cos(a)-y*Math.sin(a));return [W/2+F*u/z,z]};
const lines=[];
for(const b of blds){
 const ps=b.rings[0].map(proj), depth=ps.reduce((s,p)=>s+p[1],0)/ps.length;
 if(depth<350||ps.some(p=>p[1]<1))continue;
 const left=Math.min(...ps.map(p=>p[0])),right=Math.max(...ps.map(p=>p[0]));
 if(left>W||right<0||right-left<1)continue;
 const base=horizon+5-1.9*F*(b.base||0)/depth,top=base-b.h*1.9*F/depth;
 lines.push([left,right,Math.min(horizon,base),top,depth,Math.max(1,Math.round(b.h/3.45))]);
}
lines.sort((a,b)=>b[4]-a[4]);
const ground=[];
for(let x=0;x<W;x++){
 const ang=a+Math.atan((x-W*.5)/F);let hi=0;
 for(let k=350;k<2600;k+=10){
   let i=Math.round((1560+eye[0]+k*Math.sin(ang))/20),j=Math.round((1560-eye[1]-k*Math.cos(ang))/20);
   if(i<0||j<0||i>=157||j>=157)break;
   hi=Math.max(hi,1.8*(elev[j*157+i]-3)*F/k)
 }
 ground.push(Math.round(hi))
}
const date='2026-06-01', {sunrise}=solarDay(121.428,25.166,date);
const solar=Array.from({length:576},(_,i)=>{
 const t=i/575, minute=sunrise-65+98*(1-Math.cos(t*Math.PI))*.5;
 const s=solarAt(121.428,25.166,date,minute);
 return [W/2+F*Math.tan(s.azimuth*rad-a),horizon-F*Math.tan(s.altitude*rad)/Math.cos(s.azimuth*rad-a),minute]
});
fs.writeFileSync('scene.txt',[lines.length,...lines.map(r=>r.join(' ')),ground.join(' '),...solar.map(r=>r.join(' '))].join('\n'));
console.log(lines.length,Math.max(...ground),solar.filter((s,i)=>i%144===0||i===575));
