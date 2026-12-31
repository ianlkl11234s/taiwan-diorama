import { tower } from '../beacon.js';
import { brick, cream, slate } from '../palette.js';
import { vault } from '../kit.js';

export default function baisha(s,row) {
  tower(s,row.beacon,1.84,3.38,1.37,slate,[3.6,21.6],6);
  s.cyl(brick,0,.87,0,3.45,1.7,28,3.57);
  s.box(slate,0,1.62,3.4,1.36,2.54,.29);
  vault(s,0,2.49,3.52,.78,.54,brick,cream);
  for (const x of [-.93,.93]) s.box(brick,x,1.47,3.45,.34,2.85,.62);
}
