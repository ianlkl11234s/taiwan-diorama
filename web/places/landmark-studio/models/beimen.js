import { timberStation,canopy,porch } from '../station.js';
import { sage, timber } from '../palette.js';

export default function beimen(s) {
  timberStation(s,21.4,8.6,sage,9,0,3.24);
  canopy(s,21.8,4.3,8,1.35);
  canopy(s,13,-4.3,5,1.28);
  porch(s,5.9,3.92,4.4,1.65);
  for(const x of [-8,8])s.box(timber,x,2.15,4.6,.44,3.4,.27);
}
