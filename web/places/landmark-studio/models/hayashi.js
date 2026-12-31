import { frame,slab } from '../../kit.js';
import { arcade,windows,row } from '../kit.js';
import { brick,cream,stone,glass,timber } from '../palette.js';
export default function hayashi(s) {
  const ring=[[-11,-11],[11,-11],[11,11],[-7,11]];
  for(let i=1;i<=8;i++)ring.push([-7-4*Math.sin(i*Math.PI/16),7+4*Math.cos(i*Math.PI/16)]);
  slab(s,stone,ring,0,19.4);
  for(let k=1;k<=5;k++)slab(s,cream,ring.map(([x,z])=>[x*1.024,z*1.024]),k*3.85,.23);
  for(const face of [frame(s,2,0,0),frame(s,0,-2,-Math.PI/2)]){
    for(let k=0;k<5;k++) windows(face,5,14,1.95+k*3.82,11.1,2.63,2.67);
    row(6,17.5,x=>face.box(brick,x,10,11.28,.58,19.98,.39));
    arcade(face,5,17.5,15.6,11.43,1.34,1.89);
  }
  for(let i=0;i<5;i++){
    const a=-(i+.5)*Math.PI/10;
    for(let k=0;k<5;k++)s.box(glass,-7+Math.sin(a)*4,1.9+k*3.84,7+Math.cos(a)*4,1.06,2.66,.18).rotation.y=a;
  }
  for(let k=0;k<5;k++)windows(s,6,17,2+k*3.8,-11.02,2.3,1.9);
  s.box(stone,4,21,-5,8,3.4,7);
  s.box(cream,4,22.75,-5,8.4,.28,7.36);
  for(const x of [-6,-4])s.box(timber,x,20.67,3,.24,2.45,.24);
  for(const y of [21.34,22])s.box(timber,-5,y,3,3.45,.23,.25);
}
