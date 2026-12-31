import { tower } from '../beacon.js';
import { white, glass, slate } from '../palette.js';

export default function sandiao(s,row) {
  tower(s,row.beacon,2.18,2.35,1.48,slate,[1.2,10.7],3,true);
  s.box(white,0,1.82,1.91,3.35,3.65,1.62);
  s.box(white,0,3.77,2,3.8,.35,2.65);
  s.box(glass,0,1.55,2.74,1.36,2.42,.2);
  s.box(slate,0,3.06,2.78,1.6,.18,.27);
}
