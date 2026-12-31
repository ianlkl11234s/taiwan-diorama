import { timberStation,porch } from '../station.js';
import { cream, timber } from '../palette.js';
import { frame } from '../../kit.js';

export default function rinan(s) {
  timberStation(s,12.5,7.1,cream,5,1.6,3.27);
  porch(s,6.9,4.2,3.5,2.9);
  const annex=frame(s,-10,1,0);
  timberStation(annex,6.8,5.6,timber,3,0,1.29);
  for(const x of [-6.15,3.85])s.rod(timber,[x,.6,3.77],[x+2.12,3.38,3.77],.1);
}
