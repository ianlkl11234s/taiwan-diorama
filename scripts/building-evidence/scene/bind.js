import {bindReviewed} from '../scripts/building-evidence/cohort/overlay.js';
import cuts from 'polygon-clipping';
import {centroid as centreOf,polyArea as areaOf} from './gen/geom.js';

const {row:selection,current:sceneVersion,probe}=window.parent.__sceneInput;
const rawScene={meta,buildings:blds,features:feats};
const stitch=bindReviewed(rawScene,selection.bundle,sceneVersion,selection.targets);
const trial=probe && bindReviewed(rawScene,{...selection.bundle,edits:[probe.edit]},sceneVersion);
const neighbour=probe && blds[probe.other.i];
const sceneRefs=new Map([...selection.bundle.edits,...(probe?[probe.edit]:[])].map(e=>[e.index,blds[e.index]]));
