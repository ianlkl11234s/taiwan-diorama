import * as THREE from 'three';

// 行駛中的車每幀都在動，不進陰影圖：整張重畫太貴，一格也比車身細節粗。停在路邊的車也用同一套，平常那張陰影圖一格就有一兩公尺。
// 每台車在路面放一塊平面，由著色器沿太陽方向解出車身與車室兩個方塊的影子；
// 另一塊平面畫頭燈照在路面的光斑與尾燈的紅光。座標都是車身座標：車頭 +x、路面 y=0、單位公尺。
export const carSun = {
  uSun: { value: new THREE.Vector3(0, 1, 0) },   // 指向太陽（夜裡是月亮）
  uShade: { value: new THREE.Color(1, 1, 1) },   // 路面在影子裡剩下的亮度比例
  uLamp: { value: 0 },                           // 車燈開啟程度
};
// direct 是直射光照在水平面的強度，ambient 是同一塊地面收到的天空光。影子只扣掉直射光。
export function setCarSun(dir, direct, ambient, sky) {
  carSun.uSun.value.copy(dir);
  const keep = ambient / Math.max(1e-4, ambient + direct), l = Math.max(1e-3, .2126 * sky.r + .7152 * sky.g + .0722 * sky.b);
  // 天空偏藍，影子跟著偏冷，但亮度不變。
  carSun.uShade.value.setRGB(...[sky.r, sky.g, sky.b].map(v => Math.min(1, keep * THREE.MathUtils.lerp(1, v / l, .45))));
}

// 從車款外形量出兩個方塊：整車的下半段，以及屋頂那一段。
export function carBoxes(...geometries) {
  const pts = geometries.flatMap(g => { const p = g.attributes.position; return Array.from({ length: p.count }, (_, i) => [p.getX(i), p.getY(i), p.getZ(i)]); });
  const span = (list, k) => [Math.min(...list.map(p => p[k])), Math.max(...list.map(p => p[k]))];
  const top = span(pts, 1)[1], belt = top * .62, roof = pts.filter(p => p[1] > belt + (top - belt) * .6);
  const [x0, x1] = span(pts, 0), z = span(pts, 2)[1], [r0, r1] = span(roof, 0), rz = span(roof, 2)[1];
  // 擋風玻璃是斜的，車室取屋頂與腰線之間的中間值，且不超出車身。
  const lean = Math.min(.45, (top - belt) * .6);
  return { low: [x0, x1, z, belt], high: [Math.max(x0, r0 - lean), Math.min(x1, r1 + lean), Math.min(z, rz + .08), top] };
}

function plane(x0, x1, z, y, boxes) {
  const g = new THREE.BufferGeometry(), n = 4;
  g.setAttribute('position', new THREE.Float32BufferAttribute([x0, y, z, x1, y, z, x1, y, -z, x0, y, -z], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(Array(n).fill([0, 1, 0]).flat(), 3));
  for (const [name, v] of Object.entries(boxes)) g.setAttribute(name, new THREE.Float32BufferAttribute(Array(n).fill(v).flat(), v.length));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

// 路面有起伏，平面貼著車底會被坡地切掉一塊。只把深度往鏡頭拉近幾十公分，畫面位置不變。
const lift = metres => `#include <project_vertex>
        { vec4 near = projectionMatrix * ( mvPosition + vec4( 0.0, 0.0, ${metres.toFixed(2)} * length( modelMatrix[ 0 ].xyz ) * length( instanceMatrix[ 0 ].xyz ), 0.0 ) ); gl_Position.z = near.z / near.w * gl_Position.w; }`;
const REACH = 5.2;   // 影長最多是車高的幾倍。太陽再低，影子已淡進暮色。
export function shadowPlane(...geometries) {
  const { low, high } = carBoxes(...geometries), r = high[3] * REACH;
  return plane(low[0] - r, low[1] + r, low[2] + r, .03, { aLow: low, aHigh: high });
}
// ShadowMaterial 自帶陰影圖取樣：已在樓影裡的路面，不會再被車影壓暗一次。
// 並排停放時，影子落到隔壁車位以後就由隔壁那台來畫，否則重疊的地方會壓暗兩次。
// 回傳每台車左右兩側到鄰車中心的距離（公尺），沒有鄰車就是 99。
export function rowRoom(rows, pitch) {
  const cell = pitch * 2, grid = new Map(), id = (x, y) => Math.floor(x / cell) + ',' + Math.floor(y / cell), room = new Float32Array(rows.length * 2).fill(99);
  rows.forEach((r, i) => { const k = id(r.x, r.y); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); });
  rows.forEach((r, i) => {
    const c = Math.cos(r.yaw), s = Math.sin(r.yaw);
    for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const j of grid.get(id(r.x + u * cell, r.y + v * cell)) || []) {
      const dx = rows[j].x - r.x, dy = rows[j].y - r.y, side = dx * s - dy * c, near = Math.abs(side);
      if (j === i || Math.abs(dx * c + dy * s) > pitch * 0.5 || near < pitch * 0.5 || near > pitch * 1.5) continue;
      const k = i * 2 + (side > 0 ? 0 : 1); room[k] = Math.min(room[k], near);
    }
  });
  return room;
}
export function shadowMaterial(parked = false) {
  const m = new THREE.ShadowMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  m.userData.program = 'car-shadow' + (parked ? '-row' : '');
  if (parked) m.defines = { ROW: 1 };
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, carSun);
    shader.vertexShader = `
      #ifdef ROW
        attribute vec2 aRoom; varying vec2 vRoom;
      #endif
      attribute vec4 aLow, aHigh; uniform vec3 uSun; varying vec4 vLow, vHigh; varying vec2 vAt, vSlope;
      ${shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vLow = aLow; vHigh = aHigh;
        #ifdef ROW
          vRoom = aRoom;
        #endif
        vec3 sun = normalize( uSun * mat3( modelMatrix ) * mat3( instanceMatrix ) );
        vSlope = sun.xz / max( sun.y, 1e-6 );
        float far = length( vSlope ); vSlope *= min( 1.0, ${REACH.toFixed(1)} / max( far, 1e-4 ) );
        // 平面只留影子落到的範圍，正午時幾乎貼著車身。
        vec2 reach = - vSlope * aHigh.w, lo = vec2( aLow.x, - aLow.z ) + min( reach, 0.0 ) - 0.7, hi = vec2( aLow.y, aLow.z ) + max( reach, 0.0 ) + 0.7;
        transformed.xz = clamp( transformed.xz, lo, hi );
        vAt = transformed.xz;`).replace('#include <project_vertex>', lift(.14))}`;
    shader.fragmentShader = `
      #ifdef ROW
        varying vec2 vRoom;
      #endif
      uniform vec3 uSun, uShade; varying vec4 vLow, vHigh; varying vec2 vAt, vSlope;
      // 從路面往太陽走，在哪一段高度會穿過方塊；段長大於零就是影子。
      float boxShade( vec4 b, float y0, float metre ) {
        vec2 s = vSlope + vec2( 1e-4 ), c = vec2( ( b.x + b.y ) * 0.5, 0.0 ), h = vec2( ( b.y - b.x ) * 0.5, b.z );
        vec2 t0 = ( c - h - vAt ) / s, t1 = ( c + h - vAt ) / s, near = min( t0, t1 ), far = max( t0, t1 );
        float g = min( min( far.x, far.y ), b.w ) - max( max( near.x, near.y ), y0 );
        float w = max( fwidth( g ), 1e-5 ) * max( 1.0, 0.09 / metre );
        return clamp( 0.5 + g / w, 0.0, 1.0 );
      }
      ${shader.fragmentShader.replace('gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );', `
        float metre = max( length( fwidth( vAt ) ) * 0.7, 1e-4 );
        float sun = max( boxShade( vLow, 0.16, metre ), boxShade( vHigh, vLow.w - 0.05, metre ) ) * getShadowMask();
        #ifdef ROW
          sun *= step( - vRoom.y, vAt.y ) * step( vAt.y, vRoom.x );
        #endif
        vec2 q = abs( vAt - vec2( ( vLow.x + vLow.y ) * 0.5, 0.0 ) ) - vec2( ( vLow.y - vLow.x ) * 0.5, vLow.z ) + 0.12;
        float under = 1.0 - smoothstep( -0.10, 0.50, length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 ) );
        vec3 keep = mix( vec3( 1.0 ), uShade, sun ) * ( 1.0 - 0.62 * under );
        #ifdef USE_FOG
          #ifdef FOG_EXP2
            keep = mix( keep, vec3( 1.0 ), 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth ) );
          #endif
        #endif
        // 直接畫到螢幕時，底色已經過色調映射與 sRGB 編碼。
        #ifdef TONE_MAPPING
          keep = pow( keep, vec3( 0.52 ) );
        #endif
        gl_FragColor = vec4( keep, 1.0 );`)
        .replace('#include <tonemapping_fragment>', '').replace('#include <colorspace_fragment>', '').replace('#include <fog_fragment>', '')}`;
  };
  return m;
}

const AHEAD = 30, BEHIND = 5;
export function beamPlane(model) {
  const box = new THREE.Box3().setFromBufferAttribute(model.lamp.attributes.position), y = (box.min.y + box.max.y) / 2;
  // 機車只有一盞燈。
  const twin = box.max.z - box.min.z > .5 ? model.W * .33 : 0;
  return plane(box.min.x - BEHIND, box.max.x + AHEAD, 9, .05, { aLamp: [box.max.x, box.min.x, twin, y] });
}
export function beamMaterial() {
  const m = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, blending: THREE.AdditiveBlending });
  m.userData.program = 'car-beam';
  m.onBeforeCompile = shader => {
    shader.uniforms.uLamp = carSun.uLamp;
    shader.vertexShader = `attribute vec4 aLamp; attribute float aBrake; varying vec4 vLamp; varying vec2 vAt; varying float vBrake, vWarm;
      ${shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vLamp = aLamp; vAt = transformed.xz; vBrake = aBrake; vWarm = fract( float( gl_InstanceID ) * 0.618 );`).replace('#include <project_vertex>', lift(.6))}`;
    shader.fragmentShader = `uniform float uLamp; varying vec4 vLamp; varying vec2 vAt; varying float vBrake, vWarm;
      // 近光燈：明暗截止線略低於水平，左右各約 25 度。照度依距離平方與入射角遞減。
      float beam( vec2 at ) {
        if ( at.x < 0.05 ) return 0.0;
        float h = vLamp.w, d2 = at.x * at.x + at.y * at.y + h * h, side = at.y / at.x, down = h / at.x;
        float aim = exp( - side * side * 9.0 ) * smoothstep( 0.018, 0.050, down ) * ( 0.10 + exp( - down * down * 14.0 ) );
        return aim * h / ( d2 * sqrt( d2 ) );
      }
      ${shader.fragmentShader.replace('#include <opaque_fragment>', `
        vec2 a = vec2( vAt.x - vLamp.x, vAt.y );
        float lit = ( beam( a - vec2( 0.0, vLamp.z ) ) + beam( a + vec2( 0.0, vLamp.z ) ) ) * 26.0;
        lit = lit / ( 1.0 + lit * 0.55 ) * smoothstep( ${AHEAD.toFixed(1)}, ${(AHEAD * .6).toFixed(1)}, a.x );
        float back = vLamp.y - vAt.x, r2 = back * back + vAt.y * vAt.y * 0.7;
        float red = back > 0.0 ? smoothstep( 0.0, 0.5, back ) * exp( - r2 * 0.32 ) * ( 0.10 + 0.34 * vBrake ) : 0.0;
        outgoingLight = ( mix( vec3( 1.0, 0.80, 0.54 ), vec3( 0.86, 0.93, 1.0 ), step( 0.55, vWarm ) ) * lit * 0.62 + vec3( 1.0, 0.07, 0.03 ) * red ) * uLamp;
        #include <opaque_fragment>`)}`;
  };
  return m;
}
// 尾燈踩煞車時加亮。頂點色裡紅色分量遠大於綠色的就是尾燈。
export function lampMaterial() {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true });
  m.userData.program = 'car-lamp';
  m.onBeforeCompile = shader => {
    shader.vertexShader = `attribute float aBrake;\n${shader.vertexShader.replace('#include <color_vertex>', `#include <color_vertex>
      if ( vColor.g < vColor.r * 0.5 ) vColor.rgb *= 0.55 + 1.9 * aBrake;`)}`;
  };
  return m;
}
