// 一鍵匯出模組：
//   1. 高畫質展覽海報 PNG（自動留白裱框、明體展題、經緯度、尺寸切型、風格與時間）
//   2. 3D 列印水密二進位 STL（Z-up、自動縮放至實體桌模 150 mm、支援方形／圓形／多邊形／手繪任意切塊）
//   3. 3D 通用 GLB（GLTFExporter 二進位，可直接開 Blender／macOS 快速預覽）
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';

export function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 1000);
}

export function safeName(s) {
  return (s || 'taiwan-diorama').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 48);
}

// ---------- 1. 高畫質展覽明信片／海報 PNG ----------
// 圖面與檔案欄位共用同一段出處，避免各寫各的。
export function credits({ hasForest = false, hasTrails = false, extra = '' } = {}) {
  return '地形：內政部 20 m DTM　建物：臺中官方／Overture／門牌／GBA　樹冠：Meta × WRI　© OpenStreetMap contributors (ODbL)　建築附飾與人流為示意'
    + (hasTrails ? '　步道：Mini Taiwan Pulse（林業保育署、雪霸及金門國家公園、北市與新北市政府）' : '')
    + (hasForest ? '　山林：林業保育署、玉山國家公園、國土測繪中心（外觀示意）' : '') + (extra ? `　${extra}` : '');
}

export function exportPosterPNG({
  renderSync, canvas, meta, hasForest, hasTrails, styleName, modeName, timeLabel, weatherName, exag, isDark, shapeLabel,
}) {
  // 展覽海報尺寸：2400 × 1740（3:2 黃金展間畫幅＋留白裱框與明體落款）
  const W = 2400, H = 1740;
  const padX = 128, padTop = 112, padBot = 250;
  const boxW = W - padX * 2, boxH = H - padTop - padBot;

  // 確保最新一格已完整渲染到主畫布（相容 preserveDrawingBuffer: false）
  renderSync(boxW, boxH);
  const srcW = canvas.width;
  const srcH = canvas.height;
  if (!srcW || !srcH) throw new Error('畫布尚未就緒');

  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  const ctx = out.getContext('2d');

  // 裱框底色依日夜自動切換：日間象牙美術館卡紙、夜間深曜石展框
  const bg = isDark ? '#0e1118' : '#f6f5f1';
  const ink = isDark ? '#f0eee8' : '#262624';
  const soft = isDark ? 'rgba(240, 238, 232, 0.56)' : 'rgba(38, 38, 36, 0.52)';
  const rule = isDark ? 'rgba(240, 238, 232, 0.16)' : 'rgba(38, 38, 36, 0.14)';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // 等比裁切貼入主模型畫面（cover 滿框，偏置微避左側側欄使模型居中）
  const srcAsp = srcW / srcH, boxAsp = boxW / boxH;
  let sx = 0, sy = 0, sw = srcW, sh = srcH;
  if (srcAsp > boxAsp) {
    sw = srcH * boxAsp;
    sx = (srcW - sw) * 0.54;
  } else {
    sh = srcW / boxAsp;
    sy = (srcH - sh) * 0.5;
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(padX, padTop, boxW, boxH);
  ctx.clip();
  ctx.drawImage(canvas, sx, sy, sw, sh, padX, padTop, boxW, boxH);
  ctx.restore();

  // 極細內框線
  ctx.strokeStyle = rule;
  ctx.lineWidth = 2;
  ctx.strokeRect(padX, padTop, boxW, boxH);

  // 下方展間落款區
  const baseY = padTop + boxH + 72;
  ctx.fillStyle = ink;
  ctx.font = '500 50px "PingFang TC", "Noto Sans TC", "Helvetica Neue", sans-serif';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(meta.title || '某處', padX, baseY);

  // 座標與規格副文
  const coordLine = `${meta.center.lat.toFixed(4)}°N  ${meta.center.lon.toFixed(4)}°E   ·   ${(meta.size_m / 1000).toFixed(1)} km${shapeLabel ? ' ' + shapeLabel : ''}   ·   海拔 ${Math.max(0, meta.height.min_m).toFixed(0)}–${meta.height.max_m.toFixed(0)} m   ·   垂直 ${exag.toFixed(1)}×`;
  ctx.fillStyle = soft;
  ctx.font = '300 24px "PingFang TC", "Noto Sans TC", sans-serif';
  ctx.fillText(coordLine, padX, baseY + 48);

  // 右側風格與專案落款
  ctx.textAlign = 'right';
  ctx.fillStyle = ink;
  ctx.font = '300 24px "PingFang TC", "Noto Sans TC", sans-serif';
  ctx.fillText(`${styleName}  ·  ${modeName}  ·  ${timeLabel}  ·  ${weatherName}`, W - padX, baseY - 12);

  ctx.fillStyle = soft;
  ctx.font = '300 18px "Helvetica Neue", "PingFang TC", sans-serif';
  ctx.fillText('SOMEWHERE  ·  某處  ·  somewhere.itsmigu.com', W - padX, baseY + 48);
  ctx.textAlign = 'left';

  // 細比例尺（右下，對應 500 m）
  const scalePx = 110;
  const scY = padTop + boxH + 146;
  ctx.strokeStyle = rule;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padX, scY); ctx.lineTo(W - padX, scY);
  ctx.stroke();

  ctx.fillStyle = soft;
  ctx.font = '300 17px "PingFang TC", "Noto Sans TC", sans-serif';
  ctx.fillText(credits({ hasForest, hasTrails }), padX, scY + 34, W - 2 * padX - 250);
  ctx.textAlign = 'right';
  ctx.fillText(`預覽尺寸 ${scalePx ? '2400 × 1740 px' : ''}`, W - padX, scY + 34);

  return new Promise((resolve) => {
    out.toBlob((blob) => {
      if (blob) triggerDownload(blob, `${safeName(meta.title)}_somewhere海報.png`);
      resolve({ width: W, height: H, bytes: blob?.size || 0 });
    }, 'image/png');
  });
}

// ---------- 2. 3D 列印水密 STL（Z-up、自動縮放至實體 150 mm 寬度） ----------
export function exportSTL({ terrain, walls, buildings, waterMesh, exag, bottomY, half, clipRing, meta, targetSizeMm = 150 }) {
  const root = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial();

  // 縮放係數：把模型最長邊（2 * half * 0.001）轉成實體 targetSizeMm 公釐，並轉為切片軟體慣用的 Z-up（+Y → +Z）
  const worldSpan = (half * 2) * 0.001;
  const scaleToMm = targetSizeMm / Math.max(0.1, worldSpan);

  // 1) 地形＋建物（需套用垂直誇大 exag）
  const scaledGroup = new THREE.Group();
  scaledGroup.scale.set(1, exag, 1);
  if (terrain?.geometry) scaledGroup.add(new THREE.Mesh(terrain.geometry, mat));
  if (buildings?.geometry) scaledGroup.add(new THREE.Mesh(buildings.geometry, mat));
  // 海岸模型印出完整海床，避免在上方留下沒有厚度的水面薄片。
  if (!meta.sea && waterMesh?.geometry?.attributes.position?.count) {
    scaledGroup.add(new THREE.Mesh(waterMesh.geometry, mat));
  }
  root.add(scaledGroup);

  // 2) 剖面側牆（已經含 exag 與任意切塊水密底蓋）
  if (walls?.geometry) root.add(new THREE.Mesh(walls.geometry, mat));

  // 3) 方形模型補上水密底蓋（任意切塊已在 wallGeometry 內建底蓋）
  let capGeo = null;
  if (!clipRing) {
    // 底蓋與側牆逐段對齊，避免兩片大三角形與細分側壁形成 T 接縫。
    const rim = walls.geometry.attributes.position;
    const edgeCount = rim.count / 8 - 1;
    const vertices = [];
    for (let side = 0; side < 4; side++) {
      for (let k = 0; k < edgeCount; k++) {
        const i = 2 * (side * (edgeCount + 1) + k) + 1;
        vertices.push(0, bottomY, 0, rim.getX(i + 2), bottomY, rim.getZ(i + 2), rim.getX(i), bottomY, rim.getZ(i));
      }
    }
    capGeo = new THREE.BufferGeometry();
    capGeo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    root.add(new THREE.Mesh(capGeo, mat));
  }

  // 轉為 Z-up 並把底面貼齊 z = 0，直接放進 Bambu Studio / PrusaSlicer / Cura 不用翻轉
  const wrapper = new THREE.Group();
  root.position.y = -bottomY;
  wrapper.rotation.x = Math.PI / 2;
  wrapper.scale.setScalar(scaleToMm);
  wrapper.add(root);
  wrapper.updateMatrixWorld(true);

  const exporter = new STLExporter();
  const bin = exporter.parse(wrapper, { binary: true });
  capGeo?.dispose();
  mat.dispose();

  const blob = new Blob([bin], { type: 'application/octet-stream' });
  triggerDownload(blob, `${safeName(meta.title)}_${targetSizeMm}mm_3D列印.stl`);
  return { bytes: blob.size, sizeMm: targetSizeMm };
}

// ---------- 3. 通用 3D 場景檔 GLB（Blender／macOS Quick Look／AR） ----------
export function exportGLB({ terrain, walls, buildings, waterMesh, waterWall, seaAlpha = 0.6, base, exag, meta }) {
  const root = new THREE.Group();
  root.name = meta.title || 'Somewhere';

  const scaled = new THREE.Group();
  scaled.name = 'SurfaceAndBuildings';
  scaled.scale.set(1, exag, 1);

  const mk = (src, name, color) => {
    if (!src?.geometry || !src.geometry.attributes.position?.count) return null;
    const m = new THREE.Mesh(src.geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.82 }));
    m.name = name;
    return m;
  };
  const mTer = mk(terrain, 'Terrain', '#f0efe9');
  const mBld = mk(buildings, 'Buildings', '#ffffff');
  // 非索引水面依序是海、湖池。GLB 拆成獨立物件，方便單獨隱藏海水。
  const surface = waterMesh?.geometry;
  const seaCount = surface?.userData.seaVertices || 0;
  function waterPart(start, end, name) {
    if (end <= start) return null;
    const geometry = new THREE.BufferGeometry();
    for (const attr of ['position', 'normal']) {
      const data = surface.attributes[attr].array;
      geometry.setAttribute(attr, new THREE.BufferAttribute(data.slice(start * 3, end * 3), 3));
    }
    return mk({ geometry }, name, '#6fa6b8');
  }
  const mWat = seaCount ? waterPart(seaCount, surface.attributes.position.count, 'Water') : mk(waterMesh, 'Water', '#6fa6b8');
  if (seaCount && seaAlpha > 0) {
    const sea = waterPart(0, seaCount, 'Sea');
    Object.assign(sea.material, { transparent: true, opacity: seaAlpha, depthWrite: false, roughness: 0.2 });
    scaled.add(sea);
    if (waterWall?.visible) {
      const side = new THREE.Mesh(waterWall.geometry, sea.material);
      side.name = 'WaterSection';
      root.add(side);
    }
  }
  const mWal = mk(walls, 'Walls', '#e4e1d8');
  if (mTer) scaled.add(mTer);
  if (mBld) scaled.add(mBld);
  if (mWat) scaled.add(mWat);
  root.add(scaled);
  if (mWal) root.add(mWal);
  if (base?.geometry) {
    const mBase = new THREE.Mesh(base.geometry, new THREE.MeshStandardMaterial({ color: '#2b2926', roughness: 0.5 }));
    mBase.scale.copy(base.scale);
    mBase.position.copy(base.position);
    mBase.name = 'Base';
    root.add(mBase);
  }
  root.updateMatrixWorld(true);

  const exporter = new GLTFExporter();
  return new Promise((resolve, reject) => {
    exporter.parse(
      root,
      (buf) => {
        const blob = new Blob([buf], { type: 'model/gltf-binary' });
        triggerDownload(blob, `${safeName(meta.title)}_somewhere.glb`);
        resolve({ bytes: blob.size });
      },
      (err) => reject(err),
      { binary: true },
    );
  });
}

// 每層、每片保留獨立 Mesh。GLB 帶出材質底色，程序木紋只在網頁著色。
export async function exportSpecimen(group,meta) {
  const copy=group.clone();
  copy.children.forEach((m,i)=>{ m.name='slice_'+String(i).padStart(3,'0'); });
  const binary=await new GLTFExporter().parseAsync(copy,{binary:true});
  triggerDownload(new Blob([binary],{type:'model/gltf-binary'}),safeName(meta.title)+'_'+group.name+'.glb');
  return {bytes:binary.byteLength};
}
