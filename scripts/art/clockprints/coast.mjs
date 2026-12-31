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
 const base=horizon+5-2.1*F*(b.base||0)/depth,top=base-b.h*2.1*F/depth;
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
const date='2026-06-01';
const times=(keys)=>Array.from({length:49},(_,i)=>{
 const j=keys.findIndex(([n])=>n>i);
 if(j<0)return Math.round(keys.at(-1)[1]);
 const [n0,v0]=keys[j-1], [n1,v1]=keys[j];
 return Math.round(v0+(v1-v0)*(i-n0)/(n1-n0))
});
const {sunrise,sunset}=solarDay(121.428,25.166,date)
const day=times([[0,sunrise],[48,sunset]])
const night=times([[0,1000],[8,1116],[14,1160],[18,1230],[24,1440],[30,1640],[36,1731],[38,1754],[40,1776],[42,1784],[48,1828]])
const solar=[...night,...day].map(minute=>{
 const s=solarAt(121.428,25.166,date,minute);
 const cos=Math.cos(s.azimuth*rad-a)
 return [cos>0.22?W/2+F*Math.tan(s.azimuth*rad-a):-5000,cos>0.22?horizon-F*Math.tan(s.altitude*rad)/cos:3000,minute,s.altitude]
})
fs.writeFileSync('scene.txt',[lines.length,...lines.map(r=>r.join(' ')),ground.join(' '),...solar.map(r=>r.join(' '))].join('\n'));
fs.writeFileSync('times.json',JSON.stringify({day,night}))
console.log(lines.length,solar.slice(39,48))
