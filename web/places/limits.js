import { newPlaces } from './catalog.js';

// Only enlarge the square near long runways. The rest of the map keeps
// its original tile and building budget.
// Include both thresholds even when the original gallery framed a terminal.
const large = Object.entries(newPlaces).filter(([,p])=>p.kind==='airfield' && p.span>3000)
  .map(([id,p])=>({center:p.center,km:({RCNN:4,RCKU:3.9})[id] ?? Math.ceil(p.span/100)/10}));
export function airportLimit(lon,lat) {
  const field=large.find(({center:[x,y]})=>Math.abs(x-lon)<.006 && Math.abs(y-lat)<.006);
  return field?.km ?? 3;
}
