import { hall,hip,sides,vault,row } from '../kit.js';
import { brick, stone, terracotta, cream, red } from '../palette.js';

export default function yingxi(s) {
  vault(s,0,2.6,0,2,9.6,stone);
  for(const sign of sides) {
    s.box(stone,sign*4,2.55,0,4,5.1,9.6);
    s.box(cream,0,5.45,sign*4.94,2.2,.62,.14);
    row(7,11.3,x=>s.box(stone,x,6.1,sign*4.5,.95,.5,.54));
  }
  s.box(stone,0,5.51,0,12.2,.82,9.8);
  hall(s,12,9,5.92,3.42,brick,terracotta,5);
  s.box(red,0,10.5,0,8.6,1.84,5.5);
  hip(s,terracotta,0,11.4,0,11.6,8,2.1,.65,2.9);
}
