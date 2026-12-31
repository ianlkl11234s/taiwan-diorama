// Public fixtures and inferred pedestrian lighting are separate inputs.
// Coordinates here are local metres (east, north).
import { Grid, bbox, distRings, inRing, interpolate, lineLength, polyArea, round } from './gen/geom.js';

export const lampSource = {
  label:'各縣市政府路燈清冊 · Mini Taiwan Pulse',
  license:'政府資料開放授權條款第 1 版',
};

export function localLamps(layer, project, half, clip) {
  const points = new Map();
  for (const features of layer.values()) for (const {geometry,properties:p} of features) {
    if (geometry?.type !== 'Point') continue;
    const [x,y] = project.fwd(...geometry.coordinates).map(n => round(n));
    if (!(Math.max(Math.abs(x),Math.abs(y)) < half) || (clip && !inRing(x,y,clip))) continue;
    // PMTiles buffers repeat points. A location with several bulbs gets one pool.
    const key = x + ',' + y;
    const h = Number(p.height_m);
    const level = h > 0 && h <= 5 ? 0 : h >= 8 || +p.n_lamps > 1 ? 2 : 1;
    // Optional extra fields for the lighting study. Preserve legacy triples
    // when neither a valid mounting height nor LED wattage was published.
    const height = h >= .4 && h <= 18 ? h : 0;
    const led = String(p.led).toLowerCase()==='true' || /LED/i.test(p.lamp_type || '');
    const watts = led && +p.power_w>0 && +p.power_w<=500 ? +p.power_w : 0;
    if (!points.has(key) || points.get(key)[2] < level)
      points.set(key,height || watts ? [x,y,level,height,watts] : [x,y,level]);
  }
  return [...points.values()];
}

const bounds = (x,y,r) => [x-r,y-r,x+r,y+r];
function lightIndex() {
  const grid = new Grid(25);
  return {
    add(p) { grid.insert(bounds(p[0],p[1],0),p); },
    near(x,y,r) {
      for (const [u,v] of grid.query(bounds(x,y,r))) if ((u-x)**2+(v-y)**2 < r*r) return true;
      return false;
    },
  };
}

// Proximity to retail destinations, not statutory zoning. Don't light every
// park trail because there's one corner shop somewhere in the neighbourhood.
export function plazaLights({lamps=[], blds, pois, roads, landuse, inside, dry, blocked, green}) {
  const fixtures = lamps.filter(([x,y]) => inside(x,y) && dry(x,y) && !blocked(x,y));
  const publicIndex = lightIndex(), fillIndex = lightIndex(), shops = new Grid(80);
  for (const p of fixtures) publicIndex.add(p);
  const fills = [];
  const shopsites = [];
  for (const b of blds) {
    if (b.on !== undefined || b.min_h > 0 || !(b.poi==='comm' || ['commercial','retail'].includes(b.kind))) continue;
    const [x,y,u,v] = bbox(b.rings);
    const large = polyArea(b.rings)>1400;
    shops.insert([x,y,u,v],{rings:b.rings,large});
    if (large) shopsites.push(b.rings[0]);
  }
  for (const p of pois) if (p.cat==='comm') shops.insert(bounds(p.x,p.y,0),p);
  function retail(x,y) {
    let score = 0;
    for (const p of shops.query(bounds(x,y,85))) {
      const d = p.rings ? distRings(x,y,p.rings) : Math.hypot(x-p.x,y-p.y);
      if (d<30 || (p.large && d<78)) return true;
      if (d<85 && ++score>=2) return true;
    }
    return false;
  }
  function add(x,y,kind) {
    if (!inside(x,y) || !dry(x,y) || blocked(x,y) || green(x,y) ||
        publicIndex.near(x,y,10) || fillIndex.near(x,y,14)) return;
    const p=[x,y,kind];
    fills.push(p);
    fillIndex.add(p);
  }
  function along(points,spacing,visit) {
    const length=lineLength(points);
    const count=Math.floor(length/spacing+.5);
    for(let i=0;i<count;i++) visit(...interpolate(points,(i+.5)*length/count));
  }
  // Walks and squares take precedence over inferred lights on mall aprons.
  for (const l of landuse) if (l.c==='paved' && ['square','marketplace','pedestrian'].includes(l.k)) {
    along([...l.rings[0],l.rings[0][0]],18,(x,y)=>{
      if (retail(x,y)) add(x,y,'square');
    });
  }
  for (const r of roads) if (!r.b && (r.c==='pedestrian' || r.c==='footway')) {
    along(r.pts,20,(x,y)=>{ if (retail(x,y)) add(x,y,'walk'); });
  }
  for (const ring of shopsites) {
    // Sample outward normals on long walls. Resolve either ring winding.
    for (let i=0;i<ring.length;i++) {
      const a=ring[i], b=ring[(i+1)%ring.length], length=lineLength([a,b]);
      if (length<16) continue;
      const nx=(a[1]-b[1])/length, ny=(b[0]-a[0])/length;
      along([a,b],22,(x,y)=>{
        const d=inRing(x+nx,y+ny,ring) ? -5 : 5;
        add(x+nx*d,y+ny*d,'entrance');
      });
    }
  }
  return {fixtures,fills,covered:publicIndex.near};
}
