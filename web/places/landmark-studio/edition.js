import { previewIds } from './reviewed.js';
import sites from './sites.json' with { type:'json' };

// Route selection only. The viewer separately checks the actual Worker inputs.
export function previewAt(id, pack) {
  if (!previewIds.has(id) || !Object.hasOwn(sites, id) || !pack?.center ||
      pack.clip != null || pack.shape || pack.size_m !== 800) return null;
  const site = sites[id];
  if (site.refine || site.beacon || pack.center.lon !== site.center[0] ||
      pack.center.lat !== site.center[1]) return null;
  return site;
}

// Image-only cards also link to the map. Recognize their original URLs,
// which carry just the exact card centre, size and caption. This gives the
// link a distinct recent-place key, never permission to replace a model.
export function galleryAt({center, size_m, shape, title}) {
  if (!center || size_m !== 800 || shape || !title) return null;
  for (const [id, site] of Object.entries(sites)) {
    if (center.lon === site.center[0] && center.lat === site.center[1] &&
        title === site.name.replaceAll('ˍ','・')) return id;
  }
  return null;
}
