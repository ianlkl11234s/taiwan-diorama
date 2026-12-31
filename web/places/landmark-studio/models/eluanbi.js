import { tower } from '../beacon.js';
import { white, cream, slate, glass } from '../palette.js';
import { hip } from '../kit.js';

export default function eluanbi(s,row) {
  tower(s,row.beacon,2.65,3.05,1.85,white,[1.5,5.4,10.4,15.4],4);
  for(const y of [5.26,10.26,15.26]) s.cyl(white,0,y,0,3.25-.021*y,.19,32);
  s.box(cream,0,2,2.99,2.8,4,1.54);
  hip(s,white,0,4,3,3.2,1.9,.63,0,0);
  s.box(slate,0,1.65,3.78,1.42,2.7,.18);
  s.box(glass,0,3.4,3.8,1.21,.43,.14);
}
