import { timberStation,canopy,porch } from '../station.js';
import { timber,slate,cream } from '../palette.js';
import { hip } from '../kit.js';

export default function jiji(s) {
  timberStation(s,19.5,10.75,timber,7,0,3.52);
  canopy(s,20.2,5.4,6,1.55);
  porch(s,6.4,4.14,5.5,2.14);
  s.box(cream,11.62,1.69,-2.7,3.8,3.38,3.32);
  hip(s,slate,11.6,3.38,-2.7,4.64,4,1);
}
