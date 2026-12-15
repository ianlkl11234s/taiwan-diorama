// 只有開啟田園圖層時才載入。一次烘成地表貼圖，避免每塊田各自一個 mesh。
import { tmerc, fnv1a, minRect, Grid, bbox, inPoly } from './geom.js';
import { bridgeFields, buildFarmland, pondSurfaces } from './farmland.js';
import { farmEvidence, waterSupport } from './worldcover.js';
import { bankWidth, recoverBasins } from './pond-recovery.js';
import { pondBanks } from './pond-banks.js';
import { readFarmland } from './farm-sources.js';

const handleMessage = async ({ data: { center, half, clipRing, size, basins, options } }) => {
  try {
    const { lon, lat } = center;
    const P = tmerc(lon, lat);
    const corners = [-1, 1].flatMap(x => [-1, 1].map(y => P.inv(x * (half + 25), y * (half + 25))));
    const xs = corners.map(p => p[0]), ys = corners.map(p => p[1]);
    const raw = await readFarmland([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
    const farm = buildFarmland(raw, P, half, clipRing, options);
    const counts = Object.fromEntries(['fields', 'ponds', 'canals', 'farmRoads'].map((key) => [key, farm[key].length]));
    counts.fields = new Set(farm.fields.map(f => f.sourceId)).size;
    const inferred = [];
    const surfaces = options.natural ? pondSurfaces(farm.ponds, basins, farm.pondBlockers, inferred) : farm.ponds.map(p => p.rings);
    const recovered = recoverBasins(farm,basins,options,half,clipRing);
    counts.recovered = recovered.length;
    counts.inferred = inferred.length;
    const missing = Object.keys(raw.missing || {});
    if (!options.lowWater && !surfaces.length && !Object.values(counts).some(Boolean)) return self.postMessage({ counts, missing });

    // R 田塊色差，G 田區長軸（半圈）或無田作處的乾岸草帶，B 魚塭或水渠，A 農路。
    const ctx = new OffscreenCanvas(size, size).getContext('2d', { willReadFrequently: true });
    const k = size / (2 * half);
    const evidence = options.natural && farmEvidence(options.cover,size);
    ctx.setTransform(k, 0, 0, k, size / 2, size / 2);
    ctx.lineJoin = ctx.lineCap = 'round';
    // 透明底保留抗鋸齒邊緣的原始田色和田向，避免將半透明邊緣拉成長條。
    const draw = (points, closed) => {
      ctx.moveTo(...points[0]);
      for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i]);
      if (closed) ctx.closePath();
    };
    function area(rings, color, width) {
      ctx.beginPath();
      // 只對貼圖做短圓角。原始幾何和裁切環都不改，長直線仍是直線。
      for (const ring of rings) {
        const radius = !options.natural ? 0 : width === 0 ? 7 : ring.length <= 5 ? 1.25 : 4;
        for (let j = 0; j < ring.length; j++) {
          const [x, y] = ring[j];
          const prev = ring[(j + ring.length - 1) % ring.length];
          const next = ring[(j + 1) % ring.length];
          const prevT = Math.min(0.4, radius / Math.max(0.01, Math.hypot(prev[0] - x, prev[1] - y)));
          const nextT = Math.min(0.4, radius / Math.max(0.01, Math.hypot(next[0] - x, next[1] - y)));
          const prevX = x + prevT * (prev[0] - x), prevY = y + prevT * (prev[1] - y);
          if (j) ctx.lineTo(prevX, prevY); else ctx.moveTo(prevX, prevY);
          ctx.quadraticCurveTo(x, y, x + nextT * (next[0] - x), y + nextT * (next[1] - y));
        }
        ctx.closePath();
      }
      ctx.fillStyle = color;
      ctx.fill('evenodd');
      if (!width || options.natural) return;
      ctx.strokeStyle = '#000';
      ctx.lineWidth = width;
      ctx.stroke();
    }
    for (const { rings, id, angle } of farm.fields) {
      const orientation = Math.round(((angle / Math.PI + 1) % 1) * 255);
      // 同一片耕區共享生長進度。用經緯度錨定，移動選框時色帶不跟著鏡頭跑。
      const { cx, cy } = minRect(rings);
      const [lng, latitude] = P.inv(cx, cy);
      const x = lng * 101000, y = latitude * 111000;
      const cluster = Math.sin(x / 123 + Math.cos(y / 180)) + Math.sin(y / 82 + x / 160);
      const tone = Math.round(163 + 30 * cluster + (fnv1a(id) % 57) - 28);
      area(rings, `rgb(${tone},${orientation},0)`, 1.1);
    }
    function lines(list, color, width) {
      ctx.beginPath();
      for (const points of list) draw(points, false);
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.stroke();
    }

    const widths = new Map();
    if (options.natural) options.roads.forEach((pts,i) => {
      const width = Math.ceil(options.roadWidths?.[i] || 4);
      if (!widths.has(width)) widths.set(width, []);
      widths.get(width).push(pts);
    });
    lines(farm.canals, '#0000fc', 3);
    const pixels = ctx.getImageData(0, 0, size, size).data;
    for (let i=0; i<pixels.length; i+=4) {
      if (pixels[i+3] < 128) pixels[i] = pixels[i+1] = pixels[i+2] = 0;
    }
    ctx.clearRect(-half, -half, 2 * half, 2 * half);
    if (options.natural && counts.fields) {
      ctx.fillStyle = '#000';
      for (const rings of [...options.buildings, ...options.water, ...farm.ponds.map(p => p.rings)]) {
        ctx.beginPath();
        for (const ring of rings) draw(ring,true);
        ctx.fill('evenodd');
      }
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = '#00ff00';
      for (const rings of options.cropland || []) {
        ctx.beginPath();
        for (const ring of rings) draw(ring,true);
        ctx.fill('evenodd');
      }
      ctx.globalCompositeOperation = 'source-over';
      for (const [width,list] of widths) lines(list, '#fff', width+1);
      lines(farm.farmRoads, '#fff', 3.5);
      lines(farm.canals, '#000', 3);
      if (clipRing?.length) lines([[...clipRing,clipRing[0]]], '#000', 2/k);
      const barriers = ctx.getImageData(0,0,size,size).data;
      for (let i=0; i<barriers.length; i+=4) {
        if (!barriers[i] && barriers[i+1] === 255) barriers[i+3] = 0;
        // 只約束推估空隙。明確田區、道路及水路優先，衛星分類不單獨生成田地。
        if(!evidence || barriers[i+3] || barriers[i+1] || pixels[i] || pixels[i+2])continue;
        const value=evidence[i>>2];
        if(value===40)barriers[i+1]=255;
        if(value===50 || value===80 || value===10 || value===95)barriers[i+3]=255;
      }
      bridgeFields(pixels,barriers,size,k);
      ctx.clearRect(-half,-half,2*half,2*half);
      // 補完後一次畫回原始田界。只壓低邊界亮度，不污染田向。
      lines(farm.fields.flatMap(f => f.rings.map(r => [...r,r[0]])), '#000', 0.85);
      const edges = ctx.getImageData(0,0,size,size).data;
      for (let i=0; i<pixels.length; i+=4) pixels[i] *= 1 - 0.38 * edges[i+3]/255;
      ctx.clearRect(-half, -half, 2 * half, 2 * half);
    }
    if (surfaces.length && options.natural) {
      // 池面底圖以模型幾何為準；只在兩池靠近的陸帶推估池岸，不以整個養殖區當水面。
      const tones = new Uint8Array(surfaces.length+1);
      surfaces.forEach((rings,i) => {
        const id = i+1;
        const {cx,cy} = minRect(rings), [lon,lat] = P.inv(cx,cy);
        tones[id] = 178 + fnv1a(Math.round(lon*10000)+'/'+Math.round(lat*10000)) % 78;
        // 每色階相差 8，抵消 Canvas 在抗鋸齒邊緣的預乘 alpha 量化誤差。
        area(rings, `rgb(${(id&31)*8},${((id>>5)&31)*8},${(id>>10)*8})`, 0);
      });
      ctx.fillStyle = '#000';
      for (const rings of [...options.buildings,...options.protectedLand,...options.cropland]) {
        ctx.beginPath();
        for (const ring of rings) draw(ring,true);
        ctx.fill('evenodd');
      }
      for (const rings of surfaces) for (const hole of rings.slice(1)) {
        ctx.beginPath();
        draw(hole,true);
        ctx.fill();
      }
      for (const [width, list] of widths) lines(list, '#000', width+1);
      lines(farm.farmRoads,'#000',3.5);
      lines(farm.canals,'#000',3);
      if (clipRing?.length) lines([[...clipRing,clipRing[0]]], '#000', 2/k);
      counts.fillM2 = pondBanks(ctx.getImageData(0,0,size,size).data,pixels,size,k,tones,evidence,options.cover);
      ctx.clearRect(-half,-half,2*half,2*half);
    } else if (surfaces.length) {
      ctx.fillStyle = '#000';
      ctx.fillRect(-half, -half, 2 * half, 2 * half);
      for (const rings of surfaces) {
        area(rings, `rgb(0,0,${184 + fnv1a(rings[0][0].join(',')) % 72})`, 0);
      }
      ctx.save();
      ctx.resetTransform();
      ctx.filter = `blur(${Math.min(5, 1.35 * k)}px)`;
      ctx.drawImage(ctx.canvas, 0, 0);
      ctx.restore();
      const pools = ctx.getImageData(0, 0, size, size).data;
      for (let i = 2; i < pixels.length; i += 4) pixels[i] = Math.max(pixels[i], pools[i]);
      ctx.clearRect(-half, -half, 2 * half, 2 * half);
    }
    // 補池不參與鄰池傳播、岸線外推或設備定位。
    const shore=options.cover?.water;
    const edges=new Map();
    if(recovered.length){
      // The same dry bank channel as mapped ponds, beneath the water pass.
      const banks=recovered.flatMap(rings=>rings.map(r=>[...r,r[0]]));
      ctx.filter='blur('+Math.min(18,14*k)+'px)';
      lines(banks,'#00ed00',68);
      ctx.filter='none';
      lines(banks,'#00bc00',10);
      for(const rings of recovered){
        const [x,y]=rings[0][0];
        const [lon,lat]=P.inv(x,y);
        const seed=fnv1a(x+','+y);
        const tone=Math.round(202+10*Math.sin(lon*650)+8*Math.cos(lat*880)+seed%26);
        area(rings,'rgb(0,0,'+tone+')',0);
      }
      for(const rings of recovered){
        // Weight by length, so a detailed corner cannot outvote a long dike.
        let total=0,wet=0;
        const rim=rings[0];
        if(shore)for(let i=0;i<rim.length;i++){
          const [x,y]=rim[i],[u,v]=rim[(i+1)%rim.length];
          const length=Math.hypot(u-x,v-y),steps=Math.ceil(length/15);
          for(let j=0;j<steps;j++){
            const t=(j+.5)/steps;
            const support=waterSupport(shore,.5+(x+t*(u-x))/(2*half),.5-(y+t*(v-y))/(2*half));
            if(support>.95)wet+=length/steps;
          }
          total+=length;
        }
        const width=bankWidth(rings,k,wet>total*.6);
        if(!edges.has(width))edges.set(width,[]);
        for(const ring of rings)edges.get(width).push([...ring,ring[0]]);
      }
      for(const [width,paths] of edges)lines(paths,'#00eb00',width);
      const extra=ctx.getImageData(0,0,size,size).data;
      for(let i=0;i<extra.length;i+=4)if(extra[i+3] && !pixels[i] && !pixels[i+2]){
        pixels[i+1]=Math.max(pixels[i+1],Math.round(extra[i+1]*extra[i+3]/255));
        pixels[i+2]=Math.round(extra[i+2]*extra[i+3]/255);
      }
      ctx.clearRect(-half,-half,2*half,2*half);
    }
    if(options.natural && shore && options.terrain){
      // Keep the rim of each inferred block and the mapped channel network.
      // Unmapped low water is illustrative only and cannot spawn equipment.
      const t=options.terrain,dry=options.drySurface;
      ctx.fillStyle=ctx.strokeStyle='#000';
      ctx.lineWidth=3;
      // The optical water class includes offshore shallows. It gives
      // no evidence for a pond outside a closed coastline.
      for(const rings of [...options.shoreBarriers,...(options.marine||[])]){
        ctx.beginPath();
        for(const ring of rings)draw(ring,true);
        ctx.fill('evenodd');ctx.stroke();
      }
      // The soft green bank wash extends 34 m. Only the narrow dike
      // itself should interrupt a continuous optical water signal.
      for(const [width,paths] of edges)lines(paths,'#000',width);
      lines(farm.farmRoads,'#000',4);
      lines(farm.canals,'#f00',3);
      const blocked=ctx.getImageData(0,0,size,size).data;
      ctx.clearRect(-half,-half,2*half,2*half);

      for(let y=0;y<size;y++){
        const v=1-(y+.5)/size;
        const row=Math.round((t.ext+half*(2*v-1))/t.res)*t.n;
        for(let x=0;x<size;x++){
          const i=4*(y*size+x),u=(x+.5)/size;
          if(pixels[i] || blocked[i])continue;
          const h=t.data[row+Math.round((t.ext+half*(2*u-1))/t.res)];
          if(!(h>=-4 && h<6))continue;
          const wet=waterSupport(shore,u,v);
          if(wet===null)continue;
          if(pixels[i+2]){
            if(wet<.76)pixels[i+2]=0;
          }else if(dry && wet>.91 && !blocked[i+3] && (pixels[i+1]<210 || (recovered.length && wet>.98))){
            if(!dry.cells[Math.round(v*(dry.n-1))*dry.n+Math.round(u*(dry.n-1))])continue;
            pixels[i+2]=Math.round(180+360*(wet-.91));
            counts.shore=true;
          }
        }
      }
    }
    // 圓角及水色模糊後再扣一次建築及實際路幅，避免邊緣回滲。
    if (options.natural) {
      ctx.fillStyle = ctx.strokeStyle = '#000';
      ctx.lineWidth = 1.6;
      for (const rings of options.buildings) {
        ctx.beginPath();
        for (const ring of rings) draw(ring,true);
        ctx.fill('evenodd');
        ctx.stroke();
      }
      for (const [width, list] of widths) lines(list, '#000', width + 1);
    }
    // The water shader consumes even faint blue. Clear channel pixels in
    // the final obstacle pass, including in the unstyled source view.
    if(options.natural || options.rivers?.length){
      ctx.fillStyle='#000';
      for(const rings of options.rivers || []){
        ctx.beginPath();
        for(const ring of rings)draw(ring,true);
        ctx.fill('evenodd');
      }
      const hard=ctx.getImageData(0,0,size,size).data,tidal=options.tidalMargin;
      for(let y=0;y<size;y++){
        const row=tidal && Math.round((1-(y+.5)/size)*(tidal.n-1))*tidal.n;
        for(let x=0;x<size;x++){
          const j=(y*size+x)*4;
          if(hard[j+3] || (tidal && tidal.cells[row+Math.round((x+.5)/size*(tidal.n-1))])){
            pixels[j]=pixels[j+1]=pixels[j+2]=0;
          }
        }
      }
      ctx.clearRect(-half,-half,2*half,2*half);
    }
    lines(farm.farmRoads, '#fff', 3.5);
    const paths = ctx.getImageData(0, 0, size, size).data;
    for (let i = 3; i < pixels.length; i += 4) pixels[i] = paths[i];
    const confirmed = [];
    if (options.natural && counts.ponds) {
      const grid = new Grid(100);
      basins.forEach((rings,i) => grid.insert(bbox(rings), i));
      for (const { rings } of farm.ponds) {
        const { cx, cy } = minRect(rings);
        for (const i of grid.query([cx,cy,cx,cy])) {
          if (inPoly(cx,cy,basins[i]) && inPoly(cx,cy,rings)) confirmed.push(i);
        }
      }
    }
    self.postMessage({ counts, missing, confirmed: [...new Set(confirmed)], pixels: pixels.buffer, size }, [pixels.buffer]);
  } catch (e) {
    self.postMessage({ error: e.message });
  }
};

if (typeof self !== 'undefined') self.onmessage = handleMessage;
