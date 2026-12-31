import { previewAt } from './edition.js';

export function editionArgs(p) {
  if (!p.local || !previewAt(p.landmark, p)) return '';
  return '&landmark=' + p.landmark + (p.original ? '&original=1' : '');
}

// Only frame the first visit. Reusing the viewer snapshot preserves the
// visitor's orbit and clock across the switch.
function aim(viewer, pack, id, site) {
  const { n } = pack.meta.height;
  const heights = new Float32Array(pack.height);
  const mid = Math.floor(n / 2);
  const base = viewer.places()?.heights[id] ?? (heights[mid * n + mid] - (pack.meta.base_m || 0));
  const [width, length, height] = site.size;
  const distance = Math.max(.064, Math.max(width * .84, length, height * 1.12) * .0036);
  const offset = { hayashi: 38, weather: -33, beimen: 47, redhouse: -65 }[id] ?? -24;
  viewer.setCamera(180 - site.angle + offset, 35, distance, [0, (base + height * .41) * .001, 0]);
}

export function compareLandmark(p, viewer, reload) {
  const panel = document.getElementById('landmarkCompare');
  const button = panel.querySelector('button');
  panel.hidden = true;
  button.onclick = null;
  const site = previewAt(p.landmark, p);
  if (!site || !p.local) return;
  const pack = window.__dioramaPacks[p.name];
  if (!previewAt(p.landmark, pack?.meta)) return;
  panel.querySelector('a').href = '../landmarks/#' + p.landmark;
  const failed = !p.original && !viewer.places()?.active.includes(p.landmark);
  if (!p.shot) aim(viewer, pack, p.landmark, site);
  const dial = panel.querySelector('select');
  const sun = viewer.solar();
  dial.value = sun ? String(Math.round(sun.minute)) : '';
  if (dial.selectedIndex < 0) dial.value = '';
  dial.onchange = () => {
    const date = viewer.solar()?.date || new Date(Date.now() + 8 * 3600000).toISOString().slice(0,10);
    viewer.setSolar(date, Number(dial.value));
  };
  button.disabled = false;
  button.textContent = failed ? '預覽未載入，回原版' : p.original ? '看地標模型' : '看原版街區';
  button.onclick = () => {
    button.disabled = true;
    reload({ ...p, original: !p.original, shot: viewer.snapshot() }, 'city');
  };
  panel.hidden = false;
}
