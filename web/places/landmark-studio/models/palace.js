import { frame } from '../../kit.js';
import { hall,hip,steps,windows,sides,row } from '../kit.js';
import { cream, stone, jade, red } from '../palette.js';

export default function palace(s) {
  // The forecourt contains two rectangular pools. Leave both basins clear.
  s.box(stone,0,3.5,0,126,7,24);
  s.box(stone,0,3.5,19,56,7,14);
  s.box(stone,0,3.5,-19,76,7,14);
  s.box(cream,0,11,0,123,9,39);
  for(const sign of sides) {
    const x=sign*41;
    s.box(cream,x,9,0,48,14,26);
    hip(s,jade,x,16,0,50,29,5,1.5);
    s.box(stone,sign*54,6,-8,14,12,8);
    s.box(cream,sign*27,10,-11,17,20,45);
    hip(s,jade,sign*27,20,-9,21,51,5,1.5,7);
    for(const z of [-1,1]) {
      row(6,23,u=>s.box(red,sign*46+u,12,z*13.3,.64,7,.9));
      row(5,18,u=>s.box(jade,sign*46+u,12,z*13.15,3,5,.4));
    }
    s.box(cream,sign*42,4,24.5,37,8,6);
    hip(s,jade,sign*42,8,24.5,40,8,2.8,.85);
    s.box(stone,sign*58,5,22,10,10,22);
    hip(s,jade,sign*58,10,22,12,23,3,.8);
  }
  hall(frame(s,0,8,0),37,27,14,7,cream,jade);
  hall(frame(s,0,7,0),26,19,23,4,cream,jade,5);
  windows(s,7,26,10.3,19.5,6,2.8);
  steps(s,32,25,7,16,.8);
}
