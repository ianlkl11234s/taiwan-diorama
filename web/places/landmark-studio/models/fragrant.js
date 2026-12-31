import { timberStation,canopy,porch } from '../station.js';
import { cream } from '../palette.js';

export default function fragrant(s) {
  timberStation(s,20.8,6.7,cream,7,0,3.16);
  canopy(s,18,3.35,6,1.2);
  porch(s,5.3,4.1,3.25,1.9);
  canopy(s,12,-3.35,4,1.4);
}
