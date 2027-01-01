// 地景共用地表貼圖與避讓判定。地表先鋪大範圍底色，再補小區塊與標線。
import * as THREE from 'three';
import { Grid, bbox, inPoly, distRings, polyArea } from './gen/geom.js';
import { ptInRing, distToRing } from './shape-utils.js';
import { createOrchards, orchardFrame } from './orchards.js';
import { sampleE } from './geometry.js';
import { coverAt } from './gen/worldcover.js';
import { createLandscapeDetails, drawLandscape } from './landscape-details.js';
import { createShoreLife } from './shore-life.js';

// Blend alluvial sediment only on bare patches next to mapped rivers.
// Blur at model scale so the grid never becomes a visible square boundary.
function riverBanks(ctx,grid,water,scale) {
  if(!grid?.samples.includes(60)) return;
  const rivers=water.filter(w=>['river','riverbank','stream','tidal'].includes(w.kind));
  if(!rivers.length)return;
  const {n,half,step,samples}=grid;
  const mask=document.createElement('canvas');
  mask.width=mask.height=n;
  const ink=mask.getContext('2d');
  ink.setTransform(1/step,0,0,1/step,n/2,n/2);
  ink.lineWidth=90;
  ink.strokeStyle='#b6a686';
  ink.lineJoin='round';
  for(const w of rivers){outline(ink,w.rings);ink.stroke()}
  const image=ink.getImageData(0,0,n,n);
  for(let r=0;r<n;r++)for(let c=0;c<n;c++){
    if(samples[(n-1-r)*n+c]!==60)image.data[4*(r*n+c)+3]=0;
  }
  ink.putImageData(image,0,0);
  ctx.save();
  ctx.filter='blur('+Math.max(1,scale*10)+'px)';
  ctx.globalAlpha=.6;
  ctx.drawImage(mask,-half,-half,half*2,half*2);
  ctx.restore();
}

function beachGround(ctx, f, surf) {
  if (!f.rings || !['beach', 'sand', 'camp_site'].includes(f.kind)) return;
  ctx.save();
  outline(ctx, f.rings);
  ctx.fillStyle = f.kind === 'camp_site' ? '#a0b57a' : '#e9cc96';
  ctx.fill('evenodd');
  if (f.kind === 'beach' && Number.isFinite(surf.seaLevel)) {
    ctx.clip('evenodd');
    const [left, bottom, right, top] = bbox(f.rings);
    const d = Math.max(4, (right - left) / 160, (top - bottom) / 160);
    ctx.fillStyle = '#ac916d';
    for (let y = bottom; y < top; y += d)
      for (let x = left; x < right; x += d) {
        const h = sampleE(surf.E, surf.half, surf.N, x + d / 2, y + d / 2) - surf.seaLevel;
        if (h >= 2) continue;
        ctx.globalAlpha = Math.min(0.7, (2 - h) * 0.35);
        ctx.fillRect(x, y, d, d);
      }
  }
  ctx.restore();
}
const crops = new Set(['orchard', 'vineyard', 'plant_nursery', 'greenhouse_horticulture', 'greenhouse']);
const clearings = new Set([
  ...crops,
  'runway',
  'taxiway',
  'apron',
  'solar',
  'pitch',
  'track',
  'beach',
  'sand',
  'container_terminal',
]);
const protectedKinds = new Set([
  ...clearings,
  'park',
  'industrial',
  'school',
  'university',
  'wetland',
  'mangrove',
  'salt_pond',
  'quarry',
]);
export const farmExclusions = (features) =>
  features.filter((f) => f.rings && protectedKinds.has(f.kind)).map((f) => f.rings);

function obstacles({ surf, clipRing, blds, ground }) {
  let grid;
  function indexBuildings() {
    grid = new Grid(48);
    for (const b of blds) if (b.on === undefined && b.rings?.length) grid.insert(bbox(b.rings), b.rings);
  }
  const { half, N, WL, E, seaLevel } = surf;
  const occupied = (x, y, allowWater) => {
    const u = 0.5 + x / (2 * half),
      v = 0.5 - y / (2 * half);
    const i = (Math.floor(v * ground.height) * ground.width + Math.floor(u * ground.width)) * 4;
    const k = Math.round(v * N) * (N + 1) + Math.round(u * N);
    return (
      ground.data[i] > 35 ||
      (ground.walks?.[i>>5] & (1<<((i>>2)&7))) ||
      ground.data[i + 3] > 40 ||
      (!allowWater && (Number.isFinite(WL[k]) || (seaLevel !== null && E[k] <= seaLevel)))
    );
  };
  return (x, y, r = 0, allowWater = false) => {
    if (
      Math.max(Math.abs(x), Math.abs(y)) + r >= half ||
      (clipRing && (!ptInRing(x, y, clipRing) || distToRing(x, y, clipRing) < r))
    )
      return true;
    if (
      occupied(x, y, allowWater) ||
      occupied(x + r, y, allowWater) ||
      occupied(x - r, y, allowWater) ||
      occupied(x, y + r, allowWater) ||
      occupied(x, y - r, allowWater)
    )
      return true;
    if (!grid) indexBuildings();
    for (const rings of grid.query([x - r, y - r, x + r, y + r])) {
      if (inPoly(x, y, rings) || distRings(x, y, rings) < r) return true;
    }
    return false;
  };
}

function outline(ctx, rings) {
  ctx.beginPath();
  for (const ring of rings) {
    ctx.moveTo(...ring[0]);
    for (let i = 1; i < ring.length; i++) ctx.lineTo(...ring[i]);
    ctx.closePath();
  }
}

function cropGround(ctx, f, surf, scale) {
  if (!f.rings || !crops.has(f.kind)) return;
  const glass = f.kind.startsWith('greenhouse');
  ctx.save();
  outline(ctx, f.rings);
  ctx.fillStyle = glass ? '#b6c9c0' : f.crop === 'pineapple' ? '#a1a654' : f.crop === 'tea' ? '#708e44' : '#8ca263';
  ctx.fill('evenodd');
  ctx.clip('evenodd');
  const { cx, cy, ang, L, W } = orchardFrame(f, surf);
  if (!glass && f.crop === 'tea') {
    // 從行中心沿坡面微調，限制位移小於半個行距，避免斜坡反轉時茶行交叉。
    const c = Math.cos(ang), s = Math.sin(ang), step = 4;
    const segments = Math.min(96, Math.max(2, Math.ceil(L/5)));
    const elevation = (u,v) => sampleE(surf.E,surf.half,surf.N,cx+u*c-v*s,cy+u*s+v*c);
    ctx.strokeStyle = 'rgba(39,75,28,.55)';
    ctx.lineWidth = step * 0.54;
    ctx.beginPath();
    for (let v = -Math.floor(W / 2 / step) * step; v < W / 2; v += step) {
      const target = elevation(0,v);
      const grade = (elevation(0,v+4)-elevation(0,v-4))/8;
      for (let i=0; i<=segments; i++) {
        const u = (i/segments-.5)*L;
        const shift = Math.abs(grade)<.015 ? 0 : 1.5*Math.tanh((target-elevation(u,v))/(1.5*grade));
        const x = cx+u*c-(v+shift)*s, y = cy+u*s+(v+shift)*c;
        if (!i) ctx.moveTo(x,y);
        else ctx.lineTo(x,y);
      }
    }
    ctx.stroke();
    ctx.restore();
    return;
  }
  ctx.translate(cx, cy);
  ctx.rotate(ang);
  const baseStep = glass ? 9 : f.crop === 'pineapple' ? 3 : 8;
  // 限制遠景行數，同時按目前貼圖像素密度保留小範圍可辨識的農地紋理。
  const step = Math.max(baseStep, W / 96);
  ctx.strokeStyle = glass ? '#eef8ef' : 'rgba(44,82,28,.42)';
  ctx.lineWidth = glass ? 5 : step * 0.39;
  ctx.beginPath();
  for (let y = -Math.floor(W / 2 / step) * step; y < W / 2; y += step) {
    ctx.moveTo(-L / 2, y);
    ctx.lineTo(L / 2, y);
  }
  ctx.stroke();
  // 大果園的遠景樹冠烘入同張貼圖，行距和交錯量與近景果樹相近。
  if (f.kind==='orchard' && L * W * scale * scale > 1800 && !['pineapple','grape','betel','banana','papaya'].includes(f.crop)) {
    ctx.lineCap='round';
    const width=Math.max(1.8 / scale, f.crop==='mango' ? 5.7 : f.crop==='guava' ? 3.8 : 4.3);
    // Alternating pairs of crowns break up the repeated dot pattern.
    ctx.setLineDash([1.2,7.3,.45,8.05]);
    const crownStep = Math.max(step, W / 72);
    for (let parity=0;parity<2;parity++) {
      ctx.strokeStyle=parity ? 'rgba(37,81,29,.76)' : 'rgba(56,100,38,.76)';
      ctx.lineWidth=width;
      ctx.lineDashOffset=parity*2.8;
      ctx.beginPath();
      for (let y=(-Math.floor(W/2/crownStep)+parity)*crownStep; y<W/2; y+=2*crownStep) {
        ctx.moveTo(-L/2,y);
        ctx.lineTo(L/2,y);
      }
      ctx.stroke();
      ctx.lineWidth=width*.48;
      ctx.strokeStyle='rgba(162,184,79,.45)';
      ctx.stroke();
    }
  }
  ctx.restore();
}

// 停用多年的礦場常常已經長滿草木。範圍內六成以上被衛星判成林地、灌叢或草地時，不再畫成裸露的岩面。
export function overgrown(feature, cover) {
  if (feature.kind !== 'quarry' || !feature.rings || !cover?.samples) return false;
  const [x0, y0, x1, y1] = bbox(feature.rings);
  const step = Math.max(cover.step || 20, Math.sqrt(((x1 - x0) * (y1 - y0)) / 900));
  let green = 0, known = 0;
  for (let y = y0 + step / 2; y < y1; y += step)
    for (let x = x0 + step / 2; x < x1; x += step) {
      if (!inPoly(x, y, feature.rings)) continue;
      const value = coverAt(cover, x, y);
      if (!value) continue;
      known++;
      if (value === 10 || value === 20 || value === 30) green++;
    }
  return known >= 4 && green / known >= 0.6;
}

export function buildLandscape(options) {
  const { surf, lowPower } = options;
  const features = options.features.filter((f) => !overgrown(f, options.cover));
  const group = new THREE.Group();
  const empty = { group, texture: null, cleared: null, counts: {} };
  if (!features.length) return empty;
  const canvas = document.createElement('canvas');
  const size = (canvas.width = canvas.height = lowPower ? 768 : 1536);
  const ctx = canvas.getContext('2d');
  if (!ctx) return empty;
  const scale = size / (surf.half * 2);
  ctx.setTransform(scale, 0, 0, -scale, size / 2, size / 2);
  riverBanks(ctx,options.cover,options.water,scale);
  const sorted = [...features].sort((a, b) => (b.rings ? polyArea(b.rings) : 0) - (a.rings ? polyArea(a.rings) : 0));
  const cleared = new Grid(64);
  for (const f of sorted) {
    if (f.rings && clearings.has(f.kind)) cleared.insert(bbox(f.rings), f.rings);
    drawLandscape(ctx, f);
    beachGround(ctx, f, surf);
    cropGround(ctx, f, surf, scale);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const input = { ...options, features, blocked: obstacles(options) };
  const orchards = createOrchards(input);
  const shore = createShoreLife(input);
  const details = createLandscapeDetails(input);
  group.add(orchards, shore, details);
  return {
    group,
    texture,
    cleared,
    counts: { details: details.userData.counts, shore: shore.userData.counts, agriculture: orchards.userData.counts },
  };
}

export function releaseLandscape(layer) {
  if (!layer) return;
  layer.group.removeFromParent();
  const materials = new Set();
  layer.group.traverse((o) => {
    if (o.isInstancedMesh) o.dispose();
    o.geometry?.dispose();
    if (o.material) materials.add(o.material);
  });
  for (const material of materials) material.dispose();
  layer.texture?.dispose();
}
