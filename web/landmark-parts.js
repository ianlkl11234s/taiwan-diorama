// 地標共用的少量程序構件。所有尺寸均為公尺，呼叫端必須提供已貼齊屋面／基地的 z 值。

export function localPoint(rect, u, v, z) {
  const co = Math.cos(rect.ang), si = Math.sin(rect.ang);
  return [rect.cx + u * co - v * si, rect.cy + u * si + v * co, z];
}

// 依序連接同點數的截面。封閉截面不重複起點，法向取決於輸入繞序。
export function joinSections(sol, lo, hi, bid, height, base, closed = true, color) {
  if (lo.length !== hi.length) throw new Error('截面頂點數不一致');
  const count = closed ? lo.length : lo.length-1;
  for (let i=0; i<count; i++) {
    const j = (i+1)%lo.length;
    sol.quad(lo[i],lo[j],hi[j],hi[i],bid,height,base,color);
  }
}

// 局部平面路徑沿逆時針描繪，窗梃向外略凸。
export function curvedCurtainWall(sol, rect, points, z0, z1, bid, base, {
  projection = 0.09,
  mullionEvery = 2,
  color,
} = {}) {
  if (!Array.isArray(points) || points.length < 2 || z1 <= z0) return;
  const inner = points.map(([u, v]) => localPoint(rect, u, v, z0));
  const top = points.map(([u, v]) => localPoint(rect, u, v, z1));
  joinSections(sol, inner, top, bid, 0, base, false, color);
  if (!(mullionEvery > 0)) return;
  for (let i = 0; i < points.length-1; i += mullionEvery) {
    const [u,v] = points[i];
    const du = points[i+1][0]-u, dv = points[i+1][1]-v;
    const d = Math.hypot(du,dv);
    if (!d) continue;
    const [x,y] = localPoint(rect, u+dv/d*projection, v-du/d*projection, z0);
    sol.boxRot(x,y,rect.ang+Math.atan2(dv,du),0.22,0.30,z0,z1,bid,0,base,color);
  }
}

// 同心、同軸的退縮塔段；每段下緣和上一段相接，沒有懸空樓板。
export function steppedSetbacks(sol, rect, levels, bid, height, base, color) {
  for (const level of levels) {
    const { scaleL, scaleW, z0, z1, offsetU = 0, offsetV = 0 } = level;
    if (!(z1 > z0) || !(scaleL > 0) || !(scaleW > 0)) continue;
    const [cx, cy] = localPoint(rect, offsetU, offsetV, z0);
    sol.boxRot(cx, cy, rect.ang, rect.L * scaleL, rect.W * scaleW, z0, z1, bid, height, base, color);
  }
}

// 機房、冷卻單元及排風帽皆由屋面起算；baseZ 可略低於屋面以消除 Z-fighting。
export function rooftopEquipment(sol, rect, baseZ, bid, base, units, color) {
  if (!Array.isArray(units)) return;
  for (const unit of units) {
    const { u = 0, v = 0, length, width, height, kind = 'box' } = unit;
    if (!(length > 0) || !(width > 0) || !(height > 0)) continue;
    const [cx, cy] = localPoint(rect, u, v, baseZ);
    if (kind === 'vent') {
      sol.ngonFrustum(cx, cy, rect.ang, 8, Math.min(length, width) * 0.34, Math.min(length, width) * 0.23, baseZ, baseZ + height, bid, 0, base, color);
    } else {
      sol.boxRot(cx, cy, rect.ang, length, width, baseZ, baseZ + height, bid, 0, base, color);
    }
  }
}
