// 近看時讓旋轉中心貼著地表、鏡頭不鑽進模型。全部以場景座標計算，不碰 three，方便單獨測試。
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const RAYS = Array.from({ length: 12 }, (_, i) => [Math.cos(i * Math.PI / 6), Math.sin(i * Math.PI / 6)]);

// height(x, z)：場景座標的地表高度，範圍外回傳 -Infinity。unit：一公尺的場景長度。reach：模型半寬。
export function cameraFloor({ height, unit, reach }) {
  let last = null;
  const edge = v => Math.max(-reach * .995, Math.min(reach * .995, v));
  const ground = (x, z) => height(edge(x), edge(z));
  // 近裁切面的下緣也要在地面之上，否則貼地時前方會被切開。
  function clearance(dist, near, sin) {
    return Math.max(unit() * 1.7, near * (sin + .29 * Math.sqrt(1 - sin * sin)) * 1.15, dist * .012);
  }
  // 以 45 度錐面抬高，走近崖壁或從側面進入模型時會提早緩升，不會突然跳上去。
  function floorAt(x, z, dist) {
    let top = height(x, z);
    const far = Math.min(dist * .6, unit() * 220);
    for (const k of [.12, .3, .6, 1]) for (const [u, v] of RAYS) top = Math.max(top, height(x + u * far * k, z + v * far * k) - far * k);
    return top;
  }
  return {
    height, clearance, floorAt,
    // 程式擺的鏡位（精選視角、分享連結）保留原樣，下次由使用者操作時重新起算。
    reset() { last = null; },
    // 直接改寫 position、target。follow：使用者正在操作。回傳是否還在移動。
    apply(position, target, { follow, dt = 1 / 60, near = .02 }) {
      let moving = false;
      const dist = Math.hypot(position.x - target.x, position.y - target.y, position.z - target.z);
      if (follow) {
        const w = 1 - smooth(reach * 1.3, reach * 3.6, dist), here = ground(target.x, target.z);
        if (Number.isFinite(here)) {
          const from = last ?? { x: target.x, z: target.z, lift: Math.max(0, target.y - here) };
          // 地標可以繞著半空中看；平移離開後，多出來的高度跟著收回。
          const lift = from.lift * Math.exp(-1.6 * Math.hypot(target.x - from.x, target.z - from.z) / dist);
          const gap = here + lift - target.y, step = gap * w * (1 - Math.exp(-9 * dt));
          target.y += step; position.y += step;
          moving = Math.abs(gap * w) > dist * .0008;
          last = { x: target.x, z: target.z, lift };
        }
      }
      const sin = Math.min(1, Math.max(0, (position.y - target.y) / dist));
      const floor = floorAt(position.x, position.z, dist) + clearance(dist, near, sin);
      if (position.y < floor) { position.y = floor; }
      return moving;
    },
  };
}
