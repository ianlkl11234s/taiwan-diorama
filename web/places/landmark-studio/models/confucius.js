import { frame } from '../../kit.js';
import { hall,hip,sides,steps } from '../kit.js';
import { brick, stone, cream, terracotta } from '../palette.js';

export default function confucius(s) {
  const main=frame(s,0,-8,0);
  main.box(stone,0,.58,0,21,1.16,17);
  steps(main,8,8,1.17);
  hall(main,21,17,1.15,5.9,brick,terracotta,7);
  main.box(brick,0,8.41,0,14.8,3.3,9.8);
  hip(main,terracotta,0,10,0,18.7,14,3.1,1);
  hall(frame(s,0,25,0),25,10,0,4.1,brick,terracotta,9);
  hall(frame(s,0,-26,0),34,8,0,4,brick,terracotta,11);
  for(const sign of sides) {
    const side=frame(s,16*sign,0,-sign*Math.PI/2);
    side.box(brick,0,2.2,0,42,4.4,5.9);
    hip(side,terracotta,0,4.4,0,43,7.3,1.95,.8,2);
    for(let x=-20;x<=20;x+=4) side.box(cream,x,2.1,3.17,.35,4.2,.46);
  }
}
