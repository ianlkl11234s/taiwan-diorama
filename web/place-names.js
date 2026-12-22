// Title for a box picked by coordinates. Well-known places win over old
// settlement names, which stay as the fallback where nothing else is close.
import { newPlaces } from './places/catalog.js';
import { locations } from './places/index.js';
import labels from './places/labels.json' with { type: 'json' };

export function nameAt(lon, lat, { rows = [], fame = [], stations = [] } = {}) {
  const kx = 111320 * Math.cos((lat * Math.PI) / 180);
  const away = (x, y) => Math.hypot((x - lon) * kx, (y - lat) * 110574);
  let best = '', score = Infinity;
  const offer = (name, value) => { if (name && value < score) { best = name; score = value; } };
  for (const { name, center, span } of Object.values(newPlaces)) {
    const d = away(...center);
    if (d < span * 0.3) offer(name, d / span);
  }
  if (best) return best;
  for (const [id, name] of Object.entries(labels)) {
    const d = locations[id] ? away(...locations[id]) : Infinity;
    if (d < 180) offer(name, d);
  }
  if (best) return best;
  for (const [name, x, y] of stations) {
    const d = away(x, y);
    if (d < 400) offer(name, d);
  }
  if (best) return `${best}附近`;
  rows.forEach((r, i) => {
    const d = away(r[2], r[3]);
    if (d >= 1500) return;
    // Metres of handicap by kind: towns and known villages first, then
    // landmarks, and unrecorded hamlets or natural features last.
    const known = fame[i] > 0;
    offer(r[0], d + (r[4] === 'A' ? 60 : r[4] === 'L' ? 150 : known ? 0 : r[4] === 'S' ? 350 : 500));
  });
  return best ? `${best}附近` : '';
}
