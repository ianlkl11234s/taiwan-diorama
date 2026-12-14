import * as THREE from 'three';
import { sampleE, S, T101 } from './geometry.js';
import { createStage } from './moment-stage.js';
import './moments.css';

// 以腳底為原點、面向 +Z。每套姿勢共用一份低多邊形網格，尺寸單位為公尺。
function figure(style, night) {
  const positions = [], colors = [], indices = [];
  const coats = [0x22334b,0x986146,0x383942,0xbcaa93,0x243339,0x64777e,
    0x49454c,0x974234,0x414e44,0xd2c8b6,0x283448,0xbb813e,0xede1ce];
  const coat = coats[style], pants = [0x273243,0x363338,0x47566a][style%3];
  const skin = [0xc88865,0xd9a37c,0xe6b08d][style%3];
  const hair = style%4 ? 0x252127 : 0x50382e;
  const raised = style%4 === 0;
  // 橢圓橫截面連成衣褶與肢體，逐層改變中心以做出肩線、曲肘和重心。
  function shape(color, rows) {
    const start = positions.length/3, sides = 6;
    const c = new THREE.Color(color);
    rows.forEach(([y,rx,rz,x=0,z=0],j) => {
      for (let k = 0; k < sides; k++) {
        const a = k*2*Math.PI/sides;
        positions.push(x+rx*Math.cos(a),y,z+rz*Math.sin(a));
        const shade = (0.78+0.22*Math.sin(a))*(j ? 1 : 0.65);
        colors.push(c.r*shade,c.g*shade,c.b*shade);
        const i = start+j*sides+k, next = start+j*sides+(k+1)%sides;
        if (j) indices.push(i-sides,i,next,next,next-sides,i-sides);
      }
    });
    const end = positions.length/3-sides;
    for (let k = 1; k < sides-1; k++) indices.push(start,start+k,start+k+1,end,end+k+1,end+k);
  }
  for (const side of [-1,1]) {
    const x = side*(0.095+0.01*(style%4)), z = side*(style%3)*0.046;
    shape(style%3 ? 0x25242a : 0xb6afa4,[[0,0.065,0.15,x,z+0.04],[0.105,0.059,0.12,x,z+0.03]]);
    shape(pants,[[0.08,0.058,0.077,x,z],[0.47,0.075,0.09,x,0.03+z/2],[0.9,0.097,0.113,side*0.09]]);
    const arm = side*0.223;
    if (raised && side === 1) {
      shape(coat,[[1.15,0.069,0.09,arm,0.22],[1.36,0.078,0.18,arm,0.1],[1.63,0.05,0.06,0.19,0.31]]);
      shape(skin,[[1.61,0.049,0.05,0.19,0.31],[1.73,0.042,0.05,0.18,0.34]]);
      shape(0x191d27,[[1.69,0.055,0.019,0.18,0.36],[1.86,0.055,0.019,0.18,0.36]]);
      shape(night ? 0xc9edff : 0x587188,[[1.72,0.045,0.008,0.18,0.338],[1.85,0.045,0.008,0.18,0.338]]);
    } else {
      shape(coat,[[0.88,0.055,0.066,arm,0.14],[1.1,0.077,0.084,arm*1.14],[1.39,0.071,0.082,arm*0.8]]);
    }
  }
  const hem = style%3 ? 0.78 : 0.58;
  shape(coat,[[hem,0.229,0.177],[1.04,0.205,0.154],[1.34,0.235,0.158],[1.43,0.145,0.115]]);
  shape(style%2 ? coat : 0x897766,[[1.35,0.172,0.156],[1.49,0.142,0.124]]);
  shape(skin,[[1.45,0.071,0.081,0,0.034],[1.54,0.102,0.123,0,0.033],[1.65,0.091,0.112,0,0.024]]);
  shape(hair,[[1.49,0.105,0.078,0,-0.037],[1.61,0.117,0.145],[1.69,0.081,0.099],[1.71,0.035,0.045]]);
  if (style%3 === 1) shape(coat,[[1.59,0.126,0.151],[1.69,0.116,0.135],[1.75,0.047,0.056]]);
  if (style%3 === 2) shape(0x292934,[[0.87,0.145,0.075,0,-0.188],[1.24,0.166,0.101,0,-0.18],[1.33,0.114,0.068,0,-0.16]]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// 地形經過三角網簡化，原高程網格與畫面可能相差半公尺。以實際三角面定位鞋底。
function streetHeight(geometry, surf, full) {
  const vertices = geometry.attributes.position, indices = geometry.index.array;
  const cells = new Map();
  const grid = n => Math.floor(n/12);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i+1], c = indices[i+2];
    const x = vertices.getX(a)/S, y = -vertices.getZ(a)/S;
    const bx = vertices.getX(b)/S, by = -vertices.getZ(b)/S;
    const cx = vertices.getX(c)/S, cy = -vertices.getZ(c)/S;
    const left = Math.min(x,bx,cx), right = Math.max(x,bx,cx);
    const low = Math.min(y,by,cy), high = Math.max(y,by,cy);
    if (!full && (left > -400 || right < -850 || low > 920 || high < 200)) continue;
    const dx = bx-x, dy = by-y, ex = cx-x, ey = cy-y, det = dx*ey-dy*ex;
    const z = vertices.getY(a)/S, dz = vertices.getY(b)/S-z, ez = vertices.getY(c)/S-z;
    const face = (u,v) => {
      const f = ((u-x)*ey-(v-y)*ex)/det, g = ((v-y)*dx-(u-x)*dy)/det;
      if (f >= -1e-6 && g >= -1e-6 && f+g <= 1.000001) return z+f*dz+g*ez;
    };
    for (let j = grid(left); j <= grid(right); j++) for (let k = grid(low); k <= grid(high); k++) {
      const key = j*256+k;
      if (!cells.has(key)) cells.set(key,[]);
      cells.get(key).push(face);
    }
  }
  return (x,y) => {
    for (const face of cells.get(grid(x)*256+grid(y)) || []) {
      const h = face(x,y);
      if (h !== undefined) return h;
    }
    return sampleE(surf.E,surf.half,surf.N,x,y);
  };
}

function streetScene(root, ground, night, trees, lab) {
  const crowns = [];
  for (let i = 0; i < trees.length; i += 3) {
    const x = trees[i], y = trees[i+1];
    if (x > -840 && x < -460 && y > 210 && y < 860) crowns.push([x,y]);
  }
  let seed = 101;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const blocks = [], groups = Array.from({length:13}, () => []);
  const box = (x, y, h, w, d, height, color, angle = 0) =>
    blocks.push([x, h, -y, w, height, d, color, angle]);
  const occupied = new Map();
  // 成群站立，同行者共享朝向。留出 0.68 m 站距、通道和樹穴。
  function crowd(x, y, w, d, count, targetX, targetY, plaza = false) {
    if (lab) return;
    let placed = 0;
    for (let i = 0; i < count*4 && placed < count; i++) {
      const cx = x+(random()-0.5)*w, cy = y+(random()-0.5)*d;
      const angle = Math.atan2(targetX-cx,cy-targetY)+(random()-0.5)*0.72;
      const size = 1+Math.floor(random()*5);
      for (let j = 0; j < size && placed < count; j++) {
        const u = cx+(random()-0.5)*2.8, v = cy+(random()-0.5)*2.8;
        if (Math.abs(u-x)>w/2 || Math.abs(v-y)>d/2) continue;
        if (plaza && (Math.abs(v-766)<1.45 || Math.abs(u+745)<1.1 || Math.abs(v-766)>19+(-u-713)*0.38)) continue;
        if (crowns.some(([tx,ty]) => (tx-u)**2+(ty-v)**2 < 47)) continue;
        const key = Math.floor(u/0.68)*4096+Math.floor(v/0.68);
        let overlap = occupied.has(key);
        for (let a = -1; a <= 1 && !overlap; a++) for (let b = -1; b <= 1; b++) {
          const other = occupied.get(key+a*4096+b);
          if (other && (other[0]-u)**2+(other[1]-v)**2 < 0.68**2) overlap = true;
        }
        if (overlap) continue;
        occupied.set(key,[u,v]);
        const style = Math.floor(random()*12);
        groups[style].push([u,ground(u,v),-v,angle+(random()-0.5)*0.55,0.91+random()*0.18,random()*6.28]);
        placed++;
      }
    }
  }
  function closure(x, y, endX, endY, width) {
    const dx = endX-x, dy = endY-y, angle = Math.atan2(dy,dx);
    for (const [u,v] of [[x,y],[endX,endY]]) {
      const n = Math.floor(width/1.8);
      for (let i = 0; i < n; i++) {
        const offset = (i-(n-1)/2)*1.8;
        const a = u-Math.sin(angle)*offset, b = v+Math.cos(angle)*offset;
        const h = ground(a,b);
        box(a,b,h+0.37,0.42,1.76,0.74,i%2 ? 0xe8e2d7 : 0xd95131,angle);
        box(a,b,h+0.6,0.44,1.65,0.105,0xfff4d2,angle);
      }
    }
    for (let i = 3; i < Math.hypot(dx,dy); i += 6) {
      const a = x+i*Math.cos(angle)-Math.sin(angle)*width/2;
      const b = y+i*Math.sin(angle)+Math.cos(angle)*width/2;
      const h = ground(a,b);
      box(a,b,h+0.04,0.38,0.38,0.08,0x37363a);
      box(a,b,h+0.36,0.17,0.17,0.64,0xf26127);
      box(a,b,h+0.5,0.18,0.18,0.11,0xfff4dc);
    }
  }
  closure(-503,270,-498,575,22);
  if (night) {
    closure(-694,278,-688,900,25);
    closure(-680,588,-512,584,22);
    crowd(-697,435,13,286,960,-576,353);
    crowd(-592,586,159,13,640,-576,353);
    crowd(-745,766,64,86,2100,-698,766,true);
    crowd(-500,421,12,285,740,-576,353);
    createStage(root,ground,(x,y,h) => groups[12].push([x,h,-y,-Math.PI/2,1,random()*6.28]));
  } else {
    closure(-603,265,-505,262,5);
    closure(-496,261,-420,260,3);
    crowd(-500,491,14,127,355,-535,310);
    crowd(-595,234,147,7,390,-535,310);
    crowd(-451,230,72,5,105,-535,310);
  }
  // 車道間距與標線依道路寬度示意，分段貼合地面。
  function lanes(x, y, endX, endY, offsets) {
    const length = Math.hypot(endX-x,endY-y), angle = Math.atan2(endY-y,endX-x);
    const dx = Math.cos(angle), dy = Math.sin(angle);
    for (const offset of offsets) {
      const center = Math.abs(offset)<1;
      for (let i = 1; i < length; i += center ? 1 : 8) {
        const a = x+dx*i-dy*offset, b = y+dy*i+dx*offset;
        box(a,b,ground(a,b)+0.023,center ? 1.01 : 2.9,0.13,0.015,
          center ? 0xd7aa4d : 0xd4d0c4,angle);
      }
    }
  }
  if (night) lanes(-699,280,-692,572,[-9,-5,-0.16,0.16,5,9]);
  else {
    lanes(-680,258,-514,255,[-12,-8,-4,-0.16,0.16,4,8,12]);
    for (let i = 0; i < 32; i++) {
      const y = 241+i*0.91;
      box(-518,y,ground(-518,y)+0.04,4,0.46,0.025,0xd3d1c9);
    }
  }
  // 人行道邊緣的路燈也提供固定的尺度參照。
  function lamp(x,y,dx,dy) {
    const h = ground(x,y), steel = 0x566272;
    box(x,y,h+0.38,0.26,0.26,0.76,steel);
    box(x,y,h+3.9,0.14,0.14,7.8,steel);
    box(x+dx,y+dy,h+7.8,2.15,0.10,0.10,steel,Math.atan2(dy,dx));
    box(x+dx*2,y+dy*2,h+7.72,0.94,0.42,0.15,night ? 0xffecc3 : steel,Math.atan2(dy,dx));
  }
  if (night) {
    for (let y = 307; y < 566; y += 34) lamp(-716+(y-307)*0.02,y,1,0);
  } else {
    for (let x = -670; x < -505; x += 32) lamp(x,241-(x+670)*0.023,0,1);
  }
  const matrix = new THREE.Matrix4();
  const cubes = new THREE.InstancedMesh(new THREE.BoxGeometry(),night ? new THREE.MeshBasicMaterial() : new THREE.MeshLambertMaterial(),blocks.length);
  root.add(cubes);
  blocks.forEach(([x,h,z,w,b,d,color,a], i) => {
    matrix.makeRotationY(a).scale(new THREE.Vector3(w,b,d)).setPosition(x,h,z);
    cubes.setMatrixAt(i,matrix);
    cubes.setColorAt(i,new THREE.Color(color).multiplyScalar(night ? 0.47 : 1));
  });
  const material = night ? new THREE.MeshBasicMaterial({vertexColors:true}) :
    new THREE.MeshLambertMaterial({vertexColors:true});
  const shade = new THREE.MeshBasicMaterial({color:0x1e1624,transparent:true,opacity:0.32,depthWrite:false});
  const shadows = new THREE.InstancedMesh(new THREE.CircleGeometry(1,10).rotateX(-Math.PI/2),shade,
    groups.reduce((n,g) => n+g.length,0));
  root.add(shadows);
  let index = 0;
  const moving = [];
  groups.forEach((people,style) => {
    if (!people.length) return;
    const mesh = new THREE.InstancedMesh(figure(style,night),material,people.length);
    root.add(mesh);
    people.forEach(([x,h,z,a,s],i) => {
      shadows.setMatrixAt(index++,matrix.makeScale(0.34*s,1,0.23*s).setPosition(x,h+0.032,z));
      mesh.setMatrixAt(i,matrix.makeRotationY(a).scale(new THREE.Vector3(s,s,s)).setPosition(x,h,z));
    });
    if (style%4 === 0) moving.push({mesh,people});
  });
  const lean = new THREE.Matrix4(), scale = new THREE.Vector3();
  return t => {
    for (const {mesh,people} of moving) {
      people.forEach(([x,h,z,a,s,phase],i) => {
        matrix.makeRotationY(a+0.12*Math.sin(t*1.7+phase)).multiply(
          lean.makeRotationZ(0.032*Math.sin(t*2+phase)));
        mesh.setMatrixAt(i,matrix.scale(scale.set(s,s,s)).setPosition(x,h,z));
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
}

export function createMoment(id, { model, surf, terrainGeo, tower, base, view, redraw, trees, rise, lab, blds, landuse, water, roads, elevation }) {
  const night = id === 'nye';
  const root = new THREE.Group();
  root.scale.setScalar(S);
  model.add(root);
  const ground = streetHeight(terrainGeo,surf,!!lab);
  const street = streetScene(root,ground,night,trees,lab);
  if (lab) return lab({root,tower,base,ground,trees,blds,landuse,water,roads,elevation,view,redraw});
  const towerRoot = new THREE.Group();
  towerRoot.position.set(tower.cx,base,-tower.cy);
  root.add(towerRoot);
  const pin = new THREE.Mesh(new THREE.OctahedronGeometry(1.15),new THREE.MeshBasicMaterial({color:'#ff471b'}));
  towerRoot.add(pin);
  const chapters = [[0,'信義路口'],[4,'起攀'],[14,'八段竹節'],[34,'登頂']];
  const shots = [[207,17,0.054,-546,1.8,238],[145,23,0.084,-541,0,318],[135,12,0.17,-559,260,336],[135,11,0.15,-576,494,353]];
  const panel = document.createElement('section');
  panel.id = 'moments';
  panel.innerHTML = `
    <nav class="city-tabs glass" aria-label="城市時刻">
      <a href="./#moments">← 城市時刻</a>
      <a href="?scene=nye&amp;crowd=1">101 跨年</a>
      <span aria-current="page">徒手攀登</span>
    </nav>
    <header class="glass">
      <small>城市時刻　/　TAIPEI 101　 ·　2026.01.25</small>
      <h1>從街角到塔尖</h1>
      <p>松智路雙向封閉，信義路五段部分封閉</p>
      <p>菱形標示推估高度，路線與人潮為示意</p>
    </header>
    <div class="timeline glass">
      <div><button class="play"></button><input type="range" min="0" max="36" step=".01" aria-label="場景進度"><output></output></div>
      <div class="chapters">${chapters.map(([,name]) => '<button>'+name+'</button>').join('')}</div>
    </div>`;
  document.body.append(panel);
  const slider = panel.querySelector('input'), play = panel.querySelector('.play');
  const buttons = [...panel.querySelectorAll('.chapters button')];
  const output = panel.querySelector('output');
  let t = 0, last, active = -1, previousHeight = 0;
  let running = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  function draw() {
    const part = chapters.findLastIndex(([start]) => start <= t);
    const height = Math.min(508,Math.max(0,(t-4)/30*508));
    {
      const { lower, upper, module, modules, base: foot } = T101;
      const width = height < foot ? tower.W+(lower-tower.W)*height/foot :
        height < foot+module*modules ? lower+(upper-lower)*((height-foot)%module)/module :
        height < 391 ? 48 : height < 410 ? 31 : height < 449 ? 18 : height < 463 ? 13 : 3;
      const offset = height >= 508 ? 0 : width/2+1.15;
      pin.visible = part > 0;
      pin.position.set(offset,height+1.15,offset);
    }
    street(t);
    if (part !== active) {
      active = part;
      const [az,el,d,x,h,y] = shots[Math.min(part,shots.length-1)];
      const aim = (part === 1 || part === 2) ? height : h;
      const floor = part === 0 ? ground(x,y) : base;
      view(az,el,d,[x*S,(aim+floor)*S,-y*S]);
      buttons.forEach((b,i) => b.setAttribute('aria-pressed',String(i === part)));
    } else if ((part === 1 || part === 2)) rise((height-previousHeight)*S);
    previousHeight = height;
    slider.value = t;
    output.textContent = t < 4 ? '街頭等候' : '約 '+Math.round(height)+' m';
    play.textContent = running ? '暫停' : t === 36 ? '重播' : '播放';
    redraw();
  }
  function seek(value) {
    running = false;
    active = -1;
    t = value;
    draw();
  }
  buttons.forEach((b,i) => b.onclick = () => seek(chapters[i][0]));
  slider.oninput = () => seek(+slider.value);
  play.onclick = () => {
    if (t === 36) t = 0;
    running = !running;
    last = undefined;
    draw();
  };
  draw();
  return now => {
    if (!running) return false;
    t = Math.min(36,t+Math.max(0,Math.min(0.25,(now-(last ?? now))/1000)));
    last = now;
    if (t === 36) running = false;
    draw();
    return true;
  };
}
