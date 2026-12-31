// 攝影棚只加入檢視器場景，尺寸以模型邊長為單位。木紋沿四根框料各自的長軸展開。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// 狹窄倒角只用在方形底板和木框底腳。任意切片沿用原本的外框。
export function standBase() {
  return new RoundedBoxGeometry(1, .025, 1, 1, .0022).scale(1, 40, 1);
}

function timber() {
  const w = 1024, h = 192;
  const data = new Uint8Array(w*h*4);
  let seed = 42;
  const random = () => ((seed = seed*16807 % 2147483647) / 2147483647);
  const fibres = Array.from({length: 256}, () => random());
  for (let y=0; y<h; y++) for (let x=0; x<w; x++) {
    const t = x/w, u = y + 9*Math.sin(t*5+y*0.03) + 2*Math.cos(t*17+y*0.06) + 22;
    const i = Math.floor(u), f = u-i;
    const grain = fibres[i]*(1-f)+fibres[i+1]*f;
    const v = 0.66 + 0.23*grain + 0.065*Math.sin(u*0.62) + 0.07*random();
    const k = (y*w+x)*4;
    data[k] = data[k+1] = data[k+2] = Math.round(v*255);
    data[k+3] = 255;
  }
  const map = new THREE.DataTexture(data,w,h);
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

// 四角 45° 接縫，內外緣倒角。截面由內側底部往外繞行。
function rails() {
  const profile = [[0.503,-0.047],[0.503,0.001],[0.505,0.003],
    [0.527,0.003],[0.529,0.001],[0.529,-0.032],[0.527,-0.034],
    [0.527,-0.036],[0.529,-0.038],[0.529,-0.045],[0.527,-0.047]];
  const pos = [], uv = [], idx = [];
  for (let side=0; side<4; side++) {
    const a = side*Math.PI/2, c = Math.cos(a), s = Math.sin(a);
    for (let j=0; j<profile.length; j++) {
      const k = pos.length/3;
      for (const p of [j,(j+1)%profile.length]) {
        const [r,y] = profile[p];
        for (const sign of [-1,1]) {
          const x = r*sign;
          pos.push(c*x-s*r,y,s*x+c*r);
          uv.push(0.5+x/1.06, (0.12 + (p===0 ? 0 : 0.10) + (p>=3 ? 0.18 : 0) + side*0.046 + (0.003-y)*9));
        }
      }
      idx.push(k,k+2,k+1,k+1,k+2,k+3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv,2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

export function displayStand(width) {
  const group = new THREE.Group();
  group.scale.setScalar(width);
  const wood = new THREE.MeshStandardMaterial({ map: timber(), roughness: 0.53 });
  const rim = new THREE.Mesh(rails(),wood);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(1.007,0.036,1.007),
    new THREE.MeshStandardMaterial({ color: '#302d2a', roughness: 0.88 }));
  deck.position.y = -0.029;
  const foot = new THREE.Mesh(new RoundedBoxGeometry(1.015,0.012,1.015,1,0.002),
    new THREE.MeshStandardMaterial({ color: '#211f1d', roughness: 0.84 }));
  foot.position.y = -0.053;
  for (const part of [rim,deck,foot]) {
    part.castShadow = part.receiveShadow = true;
    group.add(part);
  }
  return { group, wood };
}
