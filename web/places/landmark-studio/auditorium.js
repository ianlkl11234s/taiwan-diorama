import { frame } from '../kit.js';
import { hip, row, steps, sides, windows } from './kit.js';
import { stone, red, brick, ochre, jade, cream } from './palette.js';

export function auditorium(s,theatre) {
  const top=theatre?27:24;
  // Cruciform plinth keeps the corners open for service lanes and the narrow pool.
  s.box(stone,0,3,0,92,6,50);
  for (const sign of sides) s.box(stone,0,3,sign*33,60,6,16);
  s.box(cream,0,6,0,94,.65,83);
  steps(s,51,41,6,14,.63);
  for (const sign of sides) {
    const side=frame(s,0,0,sign*Math.PI/2);
    steps(side,23,46,6,9,.38);
    s.box(cream,sign*26,3.2,45.4,1.7,6.4,9);
    s.box(red,0,10,sign*31,78,8,6);
    windows(s,13,72,10,sign*34,6,4.2);
    for (const face of [s,side]) {
      const z=face===s?37*sign:41;
      row(15,face===s?82:69,x=>{
        face.cyl(red,x,10,z,.67,8,10);
        face.cyl(cream,x,6.7,z,.94,.84,10);
        face.box(jade,x,13.32,z,2.45,.95,2.5);
      });
      face.box(jade,0,14,z,face===s?85:73,1.35,3);
    }
  }
  s.box(brick,0,10,0,78,8,60);
  hip(s,ochre,0,14.7,0,94,84,7,3.8,29);
  s.box(red,0,(top+15)/2,0,75,top-15,47);
  for(const sign of sides) {
    windows(s,15,69,top-4,sign*23.5,5.5,3.5);
    row(15,72,x=>s.cyl(red,x,top-4.6,sign*26,.77,9,10));
    s.box(jade,0,top-.86,sign*26,80,1.72,4);
  }
  if (!theatre) {
    // Concert Hall has a gable above the lower hipped roof.
    hip(s,ochre,0,top,0,100,61,6,3,12);
    s.box(brick,0,top+3,0,73,6,28);
    hip(s,ochre,0,top+6,0,78,34,6,2,0);
  } else {
    hip(s,ochre,0,top,0,106,62,12.6,3.5,27);
    s.box(brick,0,11,-41,19,12,11);
    hip(s,ochre,0,17,-41,22,14,3,1);
  }
}
