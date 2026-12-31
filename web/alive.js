// 地景生活示意。參數用模型公尺與當地時間；不使用瀏覽器時鐘或逐格累積。
import * as THREE from 'three';
import { S } from './geometry.js';
import { LOOP_SECONDS, wrap } from './city-motion.js';

const { smoothstep, clamp } = THREE.MathUtils;
const tau = 2 * Math.PI;

function quiet(h, close, sleep, early, open) {
  return smoothstep(h, close, sleep) * (1 - smoothstep(h, early, open));
}

// 日落決定開始亮燈，分區作息控制返家與熄燈時間。一天從正午分段，
// 因此 23:59 → 00:00 會沿同一條曲線走。回傳住宅、商辦、工業三個權重。
export function windowRhythm(hour, out = new THREE.Vector3()) {
  const h = wrap(hour - 12, 24) + 12;
  const home = (.54 + .46 * smoothstep(h, 17.25, 20.75)) * (1 - .46 * smoothstep(h, 31, 35));
  return out.set(
    home * (1 - .91 * quiet(h, 21.8, 26, 28.5, 31)),
    1 - .94 * quiet(h, 18.75, 24.75, 30, 32.5),
    .84 - .45 * quiet(h, 20.5, 23.5, 28, 30)
  );
}

// 商店、景觀投光、街頭活動。這裡只計算作息，天色由日照系統決定。
// 05 時過後少數早開店家逐漸恢復。正午兩端的值和斜率相同。
export function streetRhythm(hour, out = new THREE.Vector3()) {
  const h = wrap(hour - 12, 24) + 12;
  return out.set(
    1 - .94 * quiet(h, 21.25, 24.65, 29, 33),
    1 - .89 * quiet(h, 22.2, 25, 32, 35),
    1 - .96 * quiet(h, 19.75, 25, 29, 32)
  );
}

// 都市的天空有間接光。以建物密度與天際線估計，偏鄉不放大補光。
export function cityGlow(buildings, size) {
  let count = 0, towers = 0;
  for (const b of buildings) {
    if (b.on !== undefined) continue;
    count++;
    if (b.h >= 52) towers++;
  }
  const area = (size / 1000) ** 2;
  return .38*smoothstep(count/area,100,1000) + .62*smoothstep(towers/area,2,23);
}

export const LIFE_GLSL = /* glsl */`
  uniform vec3 uAwake, uStreetLife;
  // 已打烊的店家只留很弱的安全照明，遠景依同一曲線取平均。
  float openShop(float seed, float blur) {
    float lit = smoothstep(.84 * seed, .84 * seed + .15, uStreetLife.x);
    return .045 + .955 * mix(lit, uStreetLife.x, blur);
  }
  // 街廓決定開始亮燈的區間；同棟仍逐戶開關。遠景改用平均值避免亮點爬動。
  float lifeLights(vec2 finish, float room, float blur, float night) {
    if (uAwake.x < 0.) return 1.;
    float awake = finish.x < .5 ? uAwake.x : (finish.x < 1.5 ? uAwake.y : uAwake.z);
    float delay = .015 + .12 * finish.y;
    float block = smoothstep(delay, delay + .16, night);
    float lit = smoothstep(.9 * room, .9 * room + .085, awake);
    return block * mix(lit, awake, blur);
  }
`;

// 風帶前進至最後八秒時逐漸接上前一輪，消除噪聲座標重置造成的跳動。
// 在已有 vnoise2 的 shader 使用，樹冠、稻田反光與近景稻穗共用。
export const BREEZE_GLSL = /* glsl */`
  float gustAt(float along, float across, float speed, float time) {
    vec2 p = vec2((along - speed*time)*.016, across*.008);
    float gust = vnoise2(p);
    if (time > 40.) gust = mix(gust, vnoise2(p + vec2(speed*48.*.016, 0.)), smoothstep(40.,48.,time));
    return gust;
  }
`;

// 在中心區找一段緩彎的航路。先擴張至可容納編隊與翼展的範圍，再檢查整條路徑。
// 對建築取相交外接框最高點，連很窄的高樓也不能漏過。屋頂加蓋已另留高度。
function flightPlan({ blds, tops, picker, half, ground, inside, reserved }) {
  if (half < 180) return null;
  const length = Math.min(246, half * 1.04);
  const seed = wrap(blds.length * .618 + ground(0, 0) * .13, 1);
  let best, cost = Infinity;
  for (let i = 0; i < 8; i++) {
    const angle = (seed + i * .381966) * tau, c = Math.cos(angle), s = Math.sin(angle);
    const offset = (i === 0 ? 0 : .07 + .025 * i) * half;
    const x = -s * offset, y = c * offset;
    let low = Infinity, high = -Infinity, clear = true;
    for (let a = -length/2 - 27; clear && a <= length/2 + 32; a += 8) {
      for (let b = -32; b <= 32; b += 8) {
        const u = x + c*a - s*b, v = y + s*a + c*b;
        if (!inside(u,v) || reserved(u,v)) { clear = false; break; }
        const z = ground(u, v);
        low = Math.min(low,z);
        high = Math.max(high,z);
      }
    }
    if (!clear) continue;
    const box = picker.box;
    for (let j = 0; j < blds.length; j++) {
      const k = (blds[j].on ?? j) * 4;
      const dx = .5 * (box[k+2] + box[k]) - x, dy = .5 * (box[k+3] + box[k+1]) - y;
      const w = .5 * (box[k+2] - box[k]), d = .5 * (box[k+3] - box[k+1]);
      if (Math.abs(c*dx+s*dy) > length/2 + 30 + Math.abs(c)*w + Math.abs(s)*d ||
          Math.abs(c*dy-s*dx) > 32 + Math.abs(c)*d + Math.abs(s)*w) continue;
      high = Math.max(high, tops[j]);
    }
    const score = high-low + offset*.15;
    if (score < cost && high-low < 145) {
      best = { x, y, c, s, length, z: high + 38 };
      cost = score;
    }
  }
  return best;
}

// 一處蒸氣。須有住宅群、尺度合適的獨立屋面與低矮鄰房，排除園區、景點與加蓋。
function kitchen({ blds, tops, picker, inside, reserved, half, ground, tanks = [] }) {
  const blocked = new Set(tanks.map(t => t[4]));
  for (const b of blds) if (b.on !== undefined) blocked.add(b.on);
  const { centers, box, cell, grid } = picker;
  const nearby = new Set();
  let site, cost = Infinity;
  for (let i = 0; i < blds.length; i++) {
    const b = blds[i];
    if (b.lm || b.poi || b.school || b.t || b.on !== undefined || b.arcade || blocked.has(i) ||
        ['industrial','commercial','retail','warehouse','school','hospital','factory'].includes(b.kind) ||
        !(b.h >= 3 && b.h <= 9) || !b.rings?.length) continue;
    const k = i*4, area = (box[k+2]-box[k])*(box[k+3]-box[k+1]);
    if (area < 42 || area > 290) continue;
    const x = centers[i*2], y = centers[i*2+1], distance = Math.hypot(x,y);
    if (distance > .72*half || distance >= cost || picker.pick(x,y,0) !== i || reserved(x,y)) continue;
    const z = tops[i] + (b.low ? b.low.rise - b.low.low : 0);
    if (!(z > ground(x,y) + 2)) continue;
    let neighbors = 0, clear = true;
    nearby.clear();
    for (let a = Math.floor((x-45)/cell); a <= Math.floor((x+45)/cell); a++) {
      for (let b = Math.floor((y-45)/cell); b <= Math.floor((y+45)/cell); b++) {
        for (const j of grid.get(a * 65536 + b) ?? []) nearby.add(j);
      }
    }
    for (const j of nearby) {
      if (i === j) continue;
      const dx = centers[2*j] - x, dy = centers[2*j+1] - y;
      if (dx*dx + dy*dy > 45*45) continue;
      if (blds[j].h > 17 || (dx*dx + dy*dy < 14*14 && tops[j] > z+2) || ++neighbors > 21) {
        clear = false; break;
      }
    }
    if (!clear || neighbors < 3) continue;
    for (const u of [-12, 12]) for (const v of [-12, 12]) {
      if (!inside(x+u,y+v) || ground(x+u,y+v) > z + 4) clear = false;
    }
    if (!clear) continue;
    site = { x, y, z };
    cost = distance;
  }
  return site;
}

// 墨色翼尖的水鳥。每隻共用同一組折面，肩與腕不同步，展翼時有一段滑翔。
// 一張動態網格，避免逐隻逐翼繪製。
function flock(route, half) {
  const formation = [[0,0,0],[-6,6,1.7],[-9,-7,-2],[-15,11,2.5],[-21,-9,.6]];
  const points = [[.38,.02,0],[-.36,-.02,0],[0,-.105,0],[-.14,0,.088],[-.14,0,-.088],
    [.12,0,.55],[-.22,0,.49],[-.18,0,1],[.12,0,-.55],[-.22,0,-.49],[-.18,0,-1]];
  const faces = [0,2,3, 0,4,2, 0,3,4, 3,2,1, 4,1,2, 3,1,4,
    0,3,5, 5,3,6, 5,6,7, 0,8,4, 4,8,9, 9,8,10];
  const geo = new THREE.BufferGeometry(), n = points.length;
  geo.setIndex(formation.flatMap((_,i) => faces.map(j => i*n+j)));
  const pos = new THREE.BufferAttribute(new Float32Array(n*formation.length*3),3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position',pos);
  const colors = formation.flatMap(() => points.flatMap((_,i) =>
    i === 7 || i === 10 ? [.012,.02,.035] : i < 5 ? [.85,.81,.72] : [.08,.12,.165]));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  const mat = new THREE.MeshBasicMaterial({ vertexColors:true, side:THREE.DoubleSide, transparent:true,
    depthWrite:false, forceSinglePass:true });
  const mesh = new THREE.Mesh(geo,mat);
  mesh.name = 'flock';
  mesh.frustumCulled = false;
  // 仿模型的比尺誇張，近距離仍收回到約兩公尺的翼展。
  const maxSpan = clamp(half*.0038,1.55,3.8);
  const { x,y,z,c,s,length } = route;
  function seek(t,night,rain,viewDistance) {
    const span = clamp(viewDistance*2.6,1.06,maxSpan);
    const progress = (t-14)/14;
    mat.opacity = smoothstep(progress,0,.1)*(1-smoothstep(progress,.86,1)) *
      (1-smoothstep(night,.16,.6)) * (1-smoothstep(rain,.22,.82));
    mesh.visible = mat.opacity > .002;
    if (!mesh.visible) return;
    mat.color.setScalar(1-.63*night);
    formation.forEach(([lag,side,height],i) => {
      const a = (progress-.5)*length + lag + 1.6*Math.sin(t*.6+i);
      const bend = a/length*Math.PI;
      const b = side + 12*Math.cos(bend) + 1.5*Math.sin(t*.78+i*3);
      const up = z + height + 4*Math.sin(4*progress) + Math.sin(t+i);
      const yaw = Math.atan(-12*Math.PI/length*Math.sin(bend));
      const bank = .21*Math.cos(bend)+.08*Math.sin(t+i);
      const flap = t*(2.25+i*.074)*tau+i*1.17;
      const beat = smoothstep(Math.sin(1.42*t + i*.83),-.5,.6);
      const shoulder = .14 + .55*Math.sin(flap)*beat;
      const wrist = .06 + .83*Math.sin(flap-.86)*beat;
      const scale = span*(1-.04*i);
      points.forEach(([u,v,w],j) => {
        const wing = Math.sign(w), tip = Math.abs(w) === 1;
        const base = tip ? .53 : Math.abs(w), end = tip ? .47 : 0;
        const elbow = shoulder - bank*wing, hand = wrist - bank*wing;
        const across = j < 5 ? w : wing*(base*Math.cos(elbow) + end*Math.cos(hand));
        const rise = j < 5 ? v : base*Math.sin(elbow) + end*Math.sin(hand);
        const d = a + scale*(u*Math.cos(yaw) - across*Math.sin(yaw));
        const e = b + scale*(across*Math.cos(yaw) + u*Math.sin(yaw));
        pos.setXYZ(i*n+j,x+c*d-s*e,up+scale*rise,-y-s*d-c*e);
      });
    });
    pos.needsUpdate = true;
  }
  return { mesh, seek };
}

// 屋面上方的細縷蒸氣。面片朝鏡頭，用相同風向與強度偏轉；每團首尾完全透明。
function steam(site,windDir,windAmp) {
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0],3));
  geo.setIndex([0,1,2,0,2,3]);
  geo.instanceCount = 12;
  const mat = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false,
    uniforms:{ uWindDir:windDir, uWindAmp:windAmp, uTime:{value:0}, uPower:{value:0} },
    vertexShader: /* glsl */`
      uniform vec2 uWindDir;
      uniform float uWindAmp, uTime;
      varying vec2 vUv;
      varying float vFade;
      void main() {
        float f = fract(uTime/6. + float(gl_InstanceID)/12.);
        vUv = position.xy;
        vFade = smoothstep(0.,.14,f)*(1.-smoothstep(.34,1.,f));
        float wav = sin(f*7.-1.6*uTime) + .4*sin(f*13.-uTime);
        vec2 drift = uWindDir*clamp(uWindAmp,0.,1.6)*(f*f*8.+f*1.6) + vec2(wav,-wav)*f;
        vec4 p = modelViewMatrix*vec4(drift.x, f*14., drift.y, 1.);
        p.xy += position.xy*(1.25+4.2*f)*.001;
        gl_Position = projectionMatrix*p;
      }`,
    fragmentShader: /* glsl */`
      varying vec2 vUv;
      varying float vFade;
      uniform float uPower;
      void main() {
        float r = max(0.,1.-dot(vUv,vUv));
        gl_FragColor = vec4(.81,.80,.75,uPower*vFade*r*r);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const mesh = new THREE.Mesh(geo,mat);
  mesh.position.set(site.x,site.z,-site.y);
  mesh.name = 'steam';
  mesh.frustumCulled = false;
  function seek(t,night,rain) {
    const strength = smoothstep(t,32,35)*(1-smoothstep(t,40,45))*(1-.64*night)*(1-.72*rain);
    mesh.visible = strength > .002;
    mat.uniforms.uPower.value = strength*.19;
    mat.uniforms.uTime.value = t;
  }
  return { mesh, seek };
}

export function createAlive(options) {
  const route = flightPlan(options);
  const site = kitchen(options);
  if (!site && !route) return null;
  const group = new THREE.Group();
  group.name = 'Somewhere Alive';
  group.scale.setScalar(S);
  const layers = [];
  if (route) layers.push(flock(route,options.half));
  if (site) layers.push(steam(site,options.windDir,options.windAmp));
  for (const {mesh} of layers) { mesh.visible = false; group.add(mesh); }
  return {
    group, route, site,
    active(time,night,rain) {
      // 最後一個可見畫面須再重繪一次，才能清除已經退場的物件。
      return !!((route && night < .6 && rain < .82 && time >= 14 && time <= 28) || (site && time >= 32 && time <= 45) ||
        layers.some(layer => layer.mesh.visible));
    },
    seek(seconds,night,rain,viewDistance=Infinity) {
      const time = wrap(seconds,LOOP_SECONDS);
      for (const layer of layers) layer.seek(time,night,rain,viewDistance);
    },
    dispose() {
      group.removeFromParent();
      for (const {mesh} of layers) { mesh.geometry.dispose(); mesh.material.dispose(); }
      group.clear();
    }
  };
}
