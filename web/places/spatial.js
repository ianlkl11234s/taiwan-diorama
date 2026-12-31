import extents from './extents.json' with { type: 'json' };
import outlines from './outlines.json' with { type: 'json' };
import { overlap } from './outline.js';
import { locations, resolvePlace } from './index.js';
import { newPlaces } from './catalog.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smoothstep = (edge0, edge1, value) => {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

function closed(points) {
  if (!points.length) return points;
  const first = points[0], last = points.at(-1);
  return first[0] === last[0] && first[1] === last[1] ? points : [...points, first];
}

function bounds(points) {
  let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
  for (const [x, y] of points) {
    west = Math.min(west, x);
    east = Math.max(east, x);
    south = Math.min(south, y);
    north = Math.max(north, y);
  }
  return { west, east, south, north };
}

function boundsRing({ west, east, south, north }) {
  return closed([
    [west, south],
    [east, south],
    [east, north],
    [west, north],
  ]);
}

function overlapsSquare(box, half) {
  return box.east >= -half && box.west <= half && box.north >= -half && box.south <= half;
}

function turns(a, b, c) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function between(a, b, point) {
  return point[0] >= Math.min(a[0], b[0]) && point[0] <= Math.max(a[0], b[0]) && point[1] >= Math.min(a[1], b[1]) && point[1] <= Math.max(a[1], b[1]);
}

function segmentsIntersect(a, b, c, d) {
  const abC = turns(a, b, c), abD = turns(a, b, d), cdA = turns(c, d, a), cdB = turns(c, d, b);
  if (abC === 0 && between(a, b, c)) return true;
  if (abD === 0 && between(a, b, d)) return true;
  if (cdA === 0 && between(c, d, a)) return true;
  if (cdB === 0 && between(c, d, b)) return true;
  return (abC > 0) !== (abD > 0) && (cdA > 0) !== (cdB > 0);
}

function ringsIntersect(a, b) {
  if (a.some((point) => contains(point, b)) || b.some((point) => contains(point, a))) return true;
  for (let i = 0; i < a.length; i++)
    for (let j = 0; j < b.length; j++)
      if (segmentsIntersect(a[i], a[(i + 1) % a.length], b[j], b[(j + 1) % b.length])) return true;
  return false;
}

function localRing(ring, x, y) {
  // Place modules use x=east, z=south; the city scene uses x=east, y=north.
  return ring.map(([east, north]) => [east - x, y - north]);
}

function worldRing(ring, x, y) {
  return ring.map(([east, south]) => [x + east, y - south]);
}

function contains([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[j];
    if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

function segmentDistance([x, y], [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay;
  const length2 = dx * dx + dy * dy;
  const t = length2 ? clamp(((x - ax) * dx + (y - ay) * dy) / length2, 0, 1) : 0;
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}

function polygonDistance(point, ring) {
  if (contains(point, ring)) return 0;
  let nearest = Infinity;
  for (let i = 0; i < ring.length; i++) nearest = Math.min(nearest, segmentDistance(point, ring[i], ring[(i + 1) % ring.length]));
  return nearest;
}

function corridorDistance([x, z], a, b, halfWidth) {
  return Math.max(0, segmentDistance([x, z], a, b) - halfWidth);
}

function expand(box, amount) {
  return { west: box.west - amount, east: box.east + amount, south: box.south - amount, north: box.north + amount };
}

function distanceIndex(features, cell = 96, edge = 30) {
  const cells = new Map();
  for (const [index, feature] of features.entries()) {
    const box = expand(feature.box, edge);
    for (let x = Math.floor(box.west / cell); x <= Math.floor(box.east / cell); x++)
      for (let y = Math.floor(box.south / cell); y <= Math.floor(box.north / cell); y++) {
        const key = x + '/' + y;
        const entries = cells.get(key);
        if (entries) entries.push(index);
        else cells.set(key, [index]);
      }
  }
  return (point) => {
    const entries = cells.get(Math.floor(point[0] / cell) + '/' + Math.floor(point[1] / cell));
    return entries ? Math.min(...entries.map((index) => features[index].distance(point))) : Infinity;
  };
}

function rectDistance([x, z], rect) {
  return Math.hypot(Math.max(rect.west - x, 0, x - rect.east), Math.max(rect.south - z, 0, z - rect.north));
}

function rectIntersectsRing(ring, rect) {
  if (ring.some(([x, z]) => x >= rect.west && x <= rect.east && z >= rect.south && z <= rect.north)) return true;
  const corners = [
    [rect.west, rect.south], [rect.east, rect.south], [rect.east, rect.north], [rect.west, rect.north],
  ];
  return corners.some((point) => contains(point, ring));
}

function portSite() {
  // The harbour apron replacement in preview.html, expressed in its rotated
  // local frame.  Its extent is intentionally broader than the replacement
  // test so a partly visible quay still loads, without deleting city blocks.
  const axis = [0.515, 0.857], normal = [-0.857, 0.515];
  const point = (along, across) => [axis[0] * along + normal[0] * across, axis[1] * along + normal[1] * across];
  const ring = closed([point(-255, -110), point(255, -110), point(255, 110), point(-255, 110)]);
  return {
    extent: bounds(ring),
    omit(sourceRing) {
      return sourceRing.some(([x, z]) => Math.abs(axis[0] * x + axis[1] * z) < 255 && Math.abs(normal[0] * x + normal[1] * z) < 110);
    },
    distance(point) {
      const along = axis[0] * point[0] + axis[1] * point[1];
      const across = normal[0] * point[0] + normal[1] * point[1];
      return rectDistance([along, across], { west: -255, east: 255, south: -110, north: 110 });
    },
  };
}

function outlinedSite(site) {
  const near = (point) => Math.min(...site.outlines.map((ring) => polygonDistance(point, ring)));
  return {
    extent: site.outlines.length ? expand(bounds(site.outlines.flat()), site.reach)
      : { west: -site.span / 2, east: site.span / 2, south: -site.span / 2, north: site.span / 2 },
    omit: (ring) => site.omit(ring),
    // Ruins and bridges keep the natural ground; everything else sits level.
    distance: (point) => (site.level ? near(point) : Infinity),
    clear: (point) => near(point) < 1.5,
  };
}

const area = (ring) => Math.abs(ring.reduce((sum, [x, y], i) => {
  const [u, v] = ring[(i + 1) % ring.length];
  return sum + x * v - u * y;
}, 0)) / 2;

function genericSite(site, ring) {
  if (site.outlines) return outlinedSite(site);
  const half = site.span / 2;
  return {
    extent: { west: -half, east: half, south: -half, north: half },
    // Replace what stands on the model's own outline, or a building that contains it.
    // A slim tower beside or inside a much larger block leaves that block standing.
    omit: (other) => !!ring && (overlap(other, [ring]) > 0.3 ||
      (overlap(ring, [other]) > 0.3 && area(other) < 8 * area(ring))),
    // Bridge sites have no outline, so a wide camera span never flattens ground.
    distance: (point) => (ring ? polygonDistance(point, ring) : Infinity),
  };
}

function campusSite(site) {
  const rings = site.halls.map(({ ring }) => ring);
  return {
    extent: bounds(rings.flat()),
    omit: (ring) => site.omit(ring),
    distance(point) {
      return Math.min(...rings.map((ring) => polygonDistance(point, ring)));
    },
  };
}

function airfieldSite(site,id,margin) {
  const runwayRings = site.runways.map((r) => {
    const { a, b, width } = r;
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const length = Math.hypot(dx, dz) || 1;
    // Match the grass strip drawn by runway().
    const alongX = (dx / length) * 12.5, alongZ = (dz / length) * 12.5;
    const x = (dz / length) * (width / 2 + margin(r)), z = (-dx / length) * (width / 2 + margin(r));
    return [[a[0] - alongX + x, a[1] - alongZ + z], [b[0] + alongX + x, b[1] + alongZ + z],
      [b[0] + alongX - x, b[1] + alongZ - z], [a[0] - alongX - x, a[1] - alongZ - z]];
  });
  const rings = [
    ...site.aprons,
    ...site.terminals.map(({ ring }) => ring),
    ...runwayRings,
    ...site.taxi,
  ];
  const features = [
    ...site.runways.map((runway,i) => ({
      box: bounds(runwayRings[i]),
      distance: (point) => polygonDistance(point, runwayRings[i]),
    })),
    ...[...site.taxi, ...(id==='RCTP' ? [43,47,51,55].map(i=>site.stands[i]) : [])]
      .flatMap((line) => line.slice(1).map((point, index) => ({
      box: expand(bounds([line[index], point]),12),
      distance: (sample) => corridorDistance(sample, line[index], point, 12),
    }))),
    ...[...site.aprons, ...site.terminals.map(({ ring }) => ring)].map((ring) => ({
      box: bounds(ring),
      distance: (point) => polygonDistance(point, ring),
    })),
  ];
  let distance = distanceIndex(features);
  return {
    extent: bounds(rings.flat()),
    omit: (ring) => site.omit(ring),
    distance:point=>distance(point),
    includePavement({apronLinks=[],standPad}) {
      if (!apronLinks.length && !standPad) return;
      for (const {a,b,width} of apronLinks) features.push({
        box:expand(bounds([a,b]),width/2+2),
        distance:point=>corridorDistance(point,a,b,width/2+2),
      });
      if (standPad) features.push({
        box:bounds(standPad),
        distance:point=>polygonDistance(point,standPad),
      });
      distance=distanceIndex(features);
    },
  };
}

export async function spatialSite(id) {
  if (newPlaces[id]) {
    const site = await resolvePlace(id);
    if (newPlaces[id].kind !== 'airfield') return campusSite(site);
    const { turfMargin } = await import('./airfields.js');
    return airfieldSite(site,id,turfMargin);
  }
  if (id === 'port') return portSite();
  const { sites } = await import('./landmarks.js');
  return genericSite(sites[id], outlines[id]);
}

/**
 * Plans custom-place replacement against a local, square city scene.
 *
 * `project(lon, lat)` returns local east/north metres.  `ring` and all
 * callbacks use that same east/north convention.  `omit` is exact to the
 * authored replacement geometry; `ring` is only its culling/ownership extent.
 */
export async function planPlaces({ project, half, clipRing, addition } = {}) {
  if (typeof project !== 'function' || !Number.isFinite(half) || half < 0)
    throw new TypeError('planPlaces requires project(lon, lat) and a non-negative half.');
  if (clipRing && (!Array.isArray(clipRing) || clipRing.length < 3 || !clipRing.flat().every(Number.isFinite)))
    throw new TypeError('clipRing must be an east/north polygon.');

  const planned = [];
  const entries = addition ? [[addition.id, addition.model.center]] : Object.entries(locations);
  for (const [id, lonLat] of entries) {
    const [x, y] = project(...lonLat);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const r = addition?.model.span;
    const [west,east,south,north] = addition ? [-r,r,-r,r] : extents[id];
    const ring = worldRing(boundsRing({west,east,south,north}), x, y);
    if (!overlapsSquare(bounds(ring), half) || (clipRing && !ringsIntersect(ring, clipRing))) continue;
    const site = addition ? outlinedSite(addition.model) : await spatialSite(id);
    const extent=site.extent;
    planned.push({
      id,
      x,
      y,
      ring,
      includePavement:site.includePavement,
      clear:(east,north)=>!!site.clear?.([east-x,y-north]),
      omit(sourceRing) {
        if (!Array.isArray(sourceRing) || sourceRing.length<3) return false;
        const b=bounds(sourceRing);
        if (b.west>x+extent.east || b.east<x+extent.west ||
            b.south>y-extent.south || b.north<y-extent.north) return false;
        return site.omit(localRing(sourceRing, x, y));
      },
      weight(east, north, flatMargin=0) {
        if (!Number.isFinite(east) || !Number.isFinite(north)) return 0;
        if (east-x<extent.west-30 || east-x>extent.east+30 ||
            y-north<extent.south-30 || y-north>extent.north+30) return 0;
        const distance = site.distance([east - x, y - north]);
        // A 30 m shoulder prevents a hard, visible terrain step without
        // extending the flat platform into neighbouring blocks.
        return Number.isFinite(distance) ? 1 - smoothstep(flatMargin, 30, distance) : 0;
      },
    });
  }
  return planned;
}
