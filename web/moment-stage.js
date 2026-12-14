import * as THREE from 'three';

// 市府廣場跨年舞台。座標保持資料包的公尺制：X 東、Y 上、Z 南（北座標須轉負）。
export function createStage(root, ground, performer) {
  const stage = new THREE.Group();
  stage.name = 'nye-miniature-stage';
  root.add(stage);

  const centerX = -698, centerN = 766;
  const h = ground(centerX, centerN);
  const z = n => -n;
  const matte = color => new THREE.MeshBasicMaterial({ color, toneMapped: false });
  const steel = matte('#8090a5');
  const charcoal = matte('#101522');
  const trim = matte('#31415c');
  const gold = matte('#ffc861');
  const glow = matte('#8b8191');

  function box(x, y, north, width, height, depth, material, name = '') {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z(north));
    if (name) mesh.name = name;
    stage.add(mesh);
    return mesh;
  }
  function instancedBoxes(entries, material) {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, entries.length);
    const matrix = new THREE.Matrix4();
    entries.forEach(([x, y, north, width, height, depth], i) => {
      mesh.setMatrixAt(i, matrix.makeScale(width, height, depth).setPosition(x, y, z(north)));
    });
    mesh.instanceMatrix.needsUpdate = true;
    stage.add(mesh);
    return mesh;
  }

  // 44 m 寬、22 m 深；正面朝西，演出面提高以免被微縮人潮吞沒。
  box(-695, h + 0.34, centerN, 22, 0.68, 44, charcoal, 'stage-deck');
  box(-695, h + 0.72, centerN, 21.2, 0.16, 43.2, trim, 'deck-edge');
  box(-684.6, h + 5.5, centerN, 0.7, 11, 42.8, charcoal, 'back-wall');
  box(-695, h + 13.05, centerN, 21.2, 0.38, 44.4, charcoal, 'canopy');

  // 以單一 instanced mesh 組出鋼構立柱、屋頂與 X 型桁架，避免為每根桿件增加 draw call。
  const beams = [];
  const beam = (a, b, radius = 0.16) => beams.push([a, b, radius]);
  const towerN = [744, 788], towerX = [-704.5, -685.5];
  for (const x of towerX) for (const n of towerN) {
    const base = ground(x, n);
    beam([x, base + 0.2, n], [x, h + 12.7, n], 0.23);
    beam([x - 0.7, base + 0.18, n - 0.7], [x + 0.7, base + 0.18, n + 0.7], 0.12);
  }
  for (const n of towerN) beam([-704.5, h + 12.7, n], [-685.5, h + 12.7, n], 0.22);
  for (const x of towerX) beam([x, h + 12.7, 744], [x, h + 12.7, 788], 0.22);
  for (const n of towerN) {
    beam([-704.5, h + 7.2, n], [-685.5, h + 12.7, n], 0.1);
    beam([-704.5, h + 12.7, n], [-685.5, h + 7.2, n], 0.1);
  }
  for (const x of towerX) {
    beam([x, h + 11.6, 744], [x, h + 11.6, 788], 0.1);
    for (let n = 744; n < 788; n += 2) {
      beam([x, h + 11.6, n], [x, h + 12.7, n+1], 0.065);
      beam([x, h + 12.7, n+1], [x, h + 11.6, n+2], 0.065);
    }
  }
  const truss = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6), steel, beams.length);
  const unitY = new THREE.Vector3(0, 1, 0), p0 = new THREE.Vector3(), p1 = new THREE.Vector3();
  const matrix = new THREE.Matrix4(), quaternion = new THREE.Quaternion(), scale = new THREE.Vector3();
  beams.forEach(([a, b, radius], i) => {
    p0.set(a[0], a[1], z(a[2])); p1.set(b[0], b[1], z(b[2]));
    const length = p0.distanceTo(p1);
    quaternion.setFromUnitVectors(unitY, p1.clone().sub(p0).normalize());
    matrix.compose(p0.add(p1).multiplyScalar(0.5), quaternion, scale.set(radius, length, radius));
    truss.setMatrixAt(i, matrix);
  });
  truss.instanceMatrix.needsUpdate = true;
  stage.add(truss);

  // 具方向性的燈具：暖白前光、青紫背光與屋簷下的細小追光。
  const lamps = [];
  for (let n = 748; n <= 784; n += 4) {
    lamps.push([-704.1, h + 11.8, n, 0.75, 0.48, 0.75]);
    lamps.push([-686.0, h + 11.8, n, 0.6, 0.42, 0.6]);
  }
  instancedBoxes(lamps, gold).name = 'roof-lamps';
  const uplights = [];
  for (let n = 748; n <= 784; n += 6) uplights.push([-684.8, h + 1.35, n, 0.28, 0.55, 0.5]);
  instancedBoxes(uplights, matte('#56d9e8')).name = 'backline-uplights';

  // 以同一張自繪 LED 圖分配到三面螢幕，主視覺朝向西側觀眾。
  function screen(x, north, w, height, title) {
    const canvas = document.createElement('canvas');
    canvas.width = title ? 1536 : 384;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createLinearGradient(0,0,canvas.width,512);
    gradient.addColorStop(0,'#153959');
    gradient.addColorStop(0.55,'#071326');
    gradient.addColorStop(1,'#71383d');
    ctx.fillStyle = gradient;
    ctx.fillRect(0,0,canvas.width,512);
    ctx.translate(canvas.width/2,256);
    for (let i = 0; i < 260; i++) {
      const angle = i*2.4, r = (title ? 330 : 40)+i%17*22;
      const u = Math.cos(angle)*r*1.3, v = Math.sin(angle)*r;
      ctx.strokeStyle = i%3 ? '#ffbf72' : '#fffbe0';
      ctx.lineWidth = 1+i%4;
      ctx.beginPath();
      ctx.moveTo(u,v);
      ctx.lineTo(u*1.11,v*1.11);
      ctx.stroke();
    }
    if (title) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffdf9c';
      ctx.font = '600 285px sans-serif';
      ctx.fillText('2026',0,65);
      ctx.font = '500 46px sans-serif';
      ctx.fillText('T A I P E I',0,160);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w,height), new THREE.MeshBasicMaterial({map:texture}));
    mesh.rotation.y = -Math.PI/2;
    mesh.position.set(x,h+(title ? 6.15 : 5.3),-north);
    stage.add(mesh);
  }
  screen(-685.15,766,30,9.1,true);
  // 追光在台面上展開，錐底淡出。
  const cone = new THREE.ConeGeometry(2.3,11,16,1,true);
  const intensity = [];
  for (let i = 0; i < cone.attributes.position.count; i++) {
    const value = cone.attributes.position.getY(i) > 0 ? 1 : 0.06;
    intensity.push(value,value,value);
  }
  cone.setAttribute('color',new THREE.Float32BufferAttribute(intensity,3));
  for (let i = 0; i < 10; i++) {
    const beam = new THREE.Mesh(cone,new THREE.MeshBasicMaterial({
      color:i%3 ? '#ffe5b2' : '#8ecdfb', vertexColors:true, blending:THREE.AdditiveBlending,
      transparent:true, opacity:0.24, depthWrite:false,
    }));
    const a = new THREE.Vector3(-704,h+11.7,-748-i*4);
    const b = new THREE.Vector3(-699,h+0.82,-766+(4.5-i)*2);
    beam.position.lerpVectors(a,b,0.5);
    beam.scale.y = a.distanceTo(b)/11;
    beam.quaternion.setFromUnitVectors(unitY,a.sub(b).normalize());
    stage.add(beam);
  }

  // 兩面轉向廣場的側螢幕與 PA line-array；不使用文字或外部圖像。
  for (const side of [-1, 1]) {
    const n = centerN + side * 25.2;
    box(-702, h + 5.3, n, 0.55, 8.6, 6.3, charcoal, 'side-led-frame');
    screen(-702.34,n,5.9,7.7,false);
    for (let i = 0; i < 5; i++) box(-704.8 - i * 0.1, h + 11 - i * 0.63, n - side*4.7, 0.86, 0.57, 1.12, charcoal, 'line-array');
  }

  // 前排的 modular crowd-control barrier；中央保留攝影與進出缺口。
  const rails = [];
  for (let n = 744.5; n <= 787.5; n += 2.5) {
    if (n > 762 && n < 770) continue;
    rails.push([-707.2, ground(-707.2, n) + 0.8, n, 0.16, 1.35, 2.0]);
  }
  instancedBoxes(rails, steel).name = 'front-barriers';
  for (const n of [744.5, 787.5]) box(-706.2, ground(-706.2, n) + 0.82, n, 2.1, 1.25, 0.16, steel, 'barrier-return');

  // 三人配置於舞台前緣；callback 收到的是絕對腳底高度而不是相對模型座標。
  [[-700.2, 757.5], [-699.2, 766], [-700.2, 774.5]].forEach(([x, north]) => performer(x, north, h + 0.8));
  box(-695.4, h + 1.08, 766, 2.8, 0.72, 2.0, glow, 'dj-console');

  return stage;
}
