import { Vector3 } from 'three';
import { centroid, inPoly, polyArea } from './gen/geom.js';
import { S, sampleE } from './geometry.js';

const names = {
  orchard: '果園',
  vineyard: '葡萄園',
  plant_nursery: '苗圃',
  greenhouse: '溫室',
  greenhouse_horticulture: '溫室園區',
  tea: '茶園',
  banana: '香蕉園',
  betel: '檳榔園',
  pineapple: '鳳梨田',
  citrus: '柑橘園',
  grape: '葡萄園',
  mango: '芒果園',
  pear: '梨園',
  apple: '蘋果園',
  persimmon: '柿園',
  papaya: '木瓜園',
  guava: '芭樂園',
  beach: '沙灘',
  sand: '沙地',
  beach_resort: '海水浴場',
  station: '海灘水質測站',
  camp_site: '露營區',
  marina: '遊艇港',
  harbour: '港區',
  pier: '碼頭',
  breakwater: '防波堤',
  groyne: '突堤',
  solar: '太陽光電場',
  industrial: '工業區',
  container_terminal: '貨櫃場',
  school: '學校',
  university: '大專校院',
  park: '公園',
  pitch: '球場',
  track: '運動跑道',
  runway: '機場跑道',
  taxiway: '滑行道',
  apron: '停機坪',
  wetland: '濕地',
  mangrove: '紅樹林',
  salt_pond: '鹽田',
  quarry: '採石場',
  mud: '泥灘',
  grassland: '草地',
  dam: '水壩',
  shingle: '礫灘',
  bare_rock: '裸岩',
  scree: '碎石坡',
};

function anchor(f) {
  if (f.point) return f.point;
  if (f.pts) return f.pts[Math.floor(f.pts.length / 2)];
  const xy = centroid(f.rings);
  if (inPoly(...xy, f.rings)) return xy;
  // 凹面、沙洲與含孔洞的地塊不能直接標在質心。
  for (const [x, y] of f.rings[0]) {
    const p = [x * 0.9 + xy[0] * 0.1, y * 0.9 + xy[1] * 0.1];
    if (inPoly(...p, f.rings)) return p;
  }
  return f.rings[0][0];
}

export function placeDescription(f) {
  const type = f.conflict ? '果園' : names[f.crop || f.kind] || '地景';
  const station = f.kind === 'station',
    estimated = !!(f.crop && f.estimate);
  const label = station
    ? f.name + ' · 測站'
    : f.conflict
      ? '果園（標記衝突）'
      : estimated
        ? type + ' · 推估'
        : f.name || type;
  const note = station
    ? '海保署採樣紀錄 ' + f.date + '，不代表浴場範圍或開放狀態。'
    : estimated
      ? f.town + ' · 依農業部 114 年農情調查推估，未確認個別地塊。'
      : f.conflict
        ? '作物標記不一致，保留通用果樹。'
        : type + ' · OpenStreetMap 圖徵，造型與排列為示意。';
  const url = station
    ? 'https://data.gov.tw/dataset/161499'
    : estimated
      ? 'https://data.gov.tw/dataset/7302'
      : 'https://www.openstreetmap.org/' + (f.ref.startsWith('r') ? 'relation/' : 'way/') + f.ref.slice(1);
  return { label, note, url };
}

export function landscapeLabels(features, surf, redraw) {
  const el = (id) => document.getElementById(id);
  const pins = el('landscapePins'),
    select = el('landscapePlaces'),
    toggle = el('landscapeLabels'),
    source = el('landscapeSource');
  pins.replaceChildren();
  select.replaceChildren();
  el('placeTools').hidden = !features.length;
  if (!features.length) return null;
  const weight = (f) =>
    f.kind === 'beach_resort' ? 6 : f.kind === 'station' ? 5 : f.crop ? 4 : f.name ? 3 : f.conflict ? 2 : 1;
  const ranked = features
    .map((f) => ({ f, score: weight(f), area: f.rings ? polyArea(f.rings) : 0 }))
    .sort((a, b) => b.score - a.score || b.area - a.area);
  const places = new Map();
  for (const { f } of ranked) {
    const info = placeDescription(f);
    if (places.has(info.label)) continue;
    const [x, y] = anchor(f);
    const h = Math.max(surf.seaLevel ?? -Infinity, sampleE(surf.E, surf.half, surf.N, x, y));
    const pos = new Vector3(x * S, h * S, -y * S);
    select.add(new Option(info.label, String(places.size)));
    places.set(info.label, { ...info, pos });
  }
  const entries = [...places.values()];
  function choose(index) {
    select.selectedIndex = index;
    const item = entries[index];
    source.textContent = item.note + ' ';
    const a = document.createElement('a');
    a.href = item.url;
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = '查看來源';
    source.append(a);
  }
  choose(0);
  const buttons = entries.slice(0, 4).map((_, i) => {
    const btn = document.createElement('button');
    btn.hidden = true;
    pins.append(btn);
    btn.onclick = () => {
      choose(Number(btn.value));
      window.__ui.setStage(3);
      el('naturePanel').open = true;
      el('landscapePanel').open = true;
      select.scrollIntoView({ block: 'nearest' });
      select.focus({ preventScroll: true });
      redraw();
    };
    return btn;
  });
  select.onchange = () => {
    choose(select.selectedIndex);
    toggle.checked = true;
    redraw();
  };
  toggle.onchange = redraw;
  const p = new Vector3();
  return (camera, model) => {
    const used = [];
    if (toggle.checked && !document.body.classList.contains('clean')) {
      const first = select.selectedIndex;
      for (let i = -1; i < Math.min(entries.length, 20); i++) {
        if (i === first) continue;
        const idx = i === -1 ? first : i,
          item = entries[idx];
        p.copy(item.pos).applyMatrix4(model.matrixWorld).project(camera);
        const x = Math.round(((p.x + 1) * innerWidth) / 2),
          y = Math.round(((1 - p.y) * innerHeight) / 2);
        if (
          Math.abs(p.z) > 1 ||
          y < 90 ||
          y > innerHeight - 18 ||
          x < (innerWidth > 700 ? 350 : 74) ||
          x > innerWidth - 74 ||
          used.some(([a, b]) => Math.abs(a - x) < 150 && Math.abs(b - y) < 46)
        )
          continue;
        const btn = buttons[used.length];
        if (btn.value !== String(idx)) {
          btn.value = String(idx);
          btn.textContent = item.label;
          btn.title = item.label + ' · ' + item.note;
        }
        btn.style.transform = 'translate(' + x + 'px,' + y + 'px) translate(-50%,-100%)';
        btn.hidden = false;
        used.push([x, y]);
        if (used.length === (innerWidth > 700 ? 4 : 2)) break;
      }
    }
    for (let i = used.length; i < buttons.length; i++) buttons[i].hidden = true;
  };
}
