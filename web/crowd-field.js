// 一公尺格網，固定位置與抽樣順序，密度數字是構圖權重。
import { pointInPoly } from './geometry.js';

function random(id) {
  let x = Math.imul(id ^ (id >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

// 不同尺度的連續雜訊，避免規律條紋及整段等寬的輪廓。
function noise(x,y,scale) {
  const a=x/scale, b=y/scale, u=Math.floor(a), v=Math.floor(b);
  const i=u+v*4096, dx=a-u, dy=b-v;
  return (1-dy)*((1-dx)*random(i)+dx*random(i+1))+
    dy*((1-dx)*random(i+4096)+dx*random(i+4097));
}

export function createField({ x0, y0, width, height, trees, blds, landuse=[], water=[] }) {
  const weights = new Float32Array(width*height);
  const blocked = new Uint8Array(weights.length);
  const open = new Uint8Array(weights.length);
  const shore = new Float32Array(weights.length).fill(Infinity);
  // 8 m 留白，另給格內隨機偏移及路線插值留餘量。
  const shoreClearance = 8.8, shoreFade = 12;
  const index = (x,y) => (y-y0)*width+x-x0;
  function each(left,bottom,right,top,visit) {
    const endX = Math.min(x0+width,Math.ceil(right)), endY = Math.min(y0+height,Math.ceil(top));
    for (let y = Math.max(y0,Math.floor(bottom)); y < endY; y++)
      for (let x = Math.max(x0,Math.floor(left)); x < endX; x++)
        visit(x+0.5,y+0.5,index(x,y));
  }
  function mask({rings},target) {
    const xs = rings[0].map(p=>p[0]), ys = rings[0].map(p=>p[1]);
    each(Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys),(x,y,i)=>{
      if (pointInPoly(x,y,rings)) target[i] = 1;
    });
  }
  for (const shape of blds) mask(shape,blocked);
  for (const shape of water) {
    mask(shape,blocked);
    for (const ring of shape.rings) for (let n=0;n<ring.length;n++) {
      const [ax,ay]=ring[n], [bx,by]=ring[(n+1)%ring.length];
      const left=Math.min(ax,bx)-shoreClearance-shoreFade, right=Math.max(ax,bx)+shoreClearance+shoreFade;
      const bottom=Math.min(ay,by)-shoreClearance-shoreFade, top=Math.max(ay,by)+shoreClearance+shoreFade;
      const vx=bx-ax, vy=by-ay, len2=vx*vx+vy*vy || 1;
      each(left,bottom,right,top,(x,y,i)=>{
        const t=Math.max(0,Math.min(1,((x-ax)*vx+(y-ay)*vy)/len2));
        shore[i]=Math.min(shore[i],Math.hypot(x-ax-t*vx,y-ay-t*vy));
      });
    }
  }
  for (let i=0;i<shore.length;i++) if (shore[i]<shoreClearance) blocked[i]=1;
  for (const shape of landuse) {
    if (['park','common','grass','pedestrian','recreation_ground'].includes(shape.k)) mask(shape,open);
  }
  for (let i=0; i<trees.length; i+=3) {
    const x=trees[i], y=trees[i+1];
    each(x-4,y-4,x+4,y+4,(u,v,k)=>{ if ((u-x)**2+(v-y)**2<16) blocked[k]=1; });
  }

  // 同一筆取最大覆蓋率，放開才套用一次，與滑鼠移動速度及事件頻率無關。
  const paint = new Map();
  function stroke(ax,ay,bx,by,radius,strength,manual=false) {
    const dx=bx-ax, dy=by-ay, len2=dx*dx+dy*dy || 1;
    const reach=radius*1.65;
    each(Math.min(ax,bx)-reach,Math.min(ay,by)-reach,Math.max(ax,bx)+reach,Math.max(ay,by)+reach,(x,y,i)=>{
      if (blocked[i]) return;
      const t=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/len2));
      const spread=0.76+0.42*noise(x,y,13)+0.18*noise(x,y,4);
      const d=Math.hypot(x-ax-t*dx,y-ay-t*dy)/(radius*spread);
      if (d>=1.4) return;
      const kernel=(1-(d/1.4)**2)**(manual ? 4 : 3);
      if (manual) paint.set(i,Math.max(paint.get(i)||0,kernel));
      else weights[i]=Math.max(weights[i],strength*kernel);
    });
  }
  function commit(strength) {
    for (const [i,k] of paint) {
      if (strength===0) weights[i]*=Math.max(0,1-2.4*k);
      else weights[i]+=strength*k*shoreWeight(i)/(1+weights[i]);
    }
    paint.clear();
  }
  function exclude(...bounds) {
    each(...bounds,(_,__,i)=>{ blocked[i]=1; weights[i]=0; });
  }

  // 從既有分布往可達的鄰格傳播，公園、步行區保留較長的稀疏尾端。
  // 只套用在場景底稿，後續不會重新填滿使用者擦除的區域。
  function spill() {
    const next=new Float32Array(weights.length);
    for (let step=0;step<18;step++) {
      for (let y=1;y<height-1;y++) for (let i=y*width+1;i<(y+1)*width-1;i++) {
        if (blocked[i]) continue;
        const adjacent=Math.max(weights[i-1],weights[i+1],weights[i-width],weights[i+width]);
        next[i]=Math.max(weights[i],adjacent*(open[i]?0.87:0.73));
      }
      weights.set(next);
    }
    // 擴散完成才衰減，避免鄰格把岸線重新填滿。
    for (let i=0;i<weights.length;i++) if (weights[i]) weights[i]*=shoreWeight(i);
  }
  // 舞台前保留窄通道，邊緣與末端逐步回到周圍的密度。
  function aisle(start,end,north) {
    each(start-10,north-6,end,north+6,(x,y,i)=>{
      const center=north+0.76*Math.sin((x-start)*0.12);
      const d=Math.abs(y-center), taper=Math.min(1,(x-start+10)/25);
      if (x>start+12 && d<0.67) { blocked[i]=1; weights[i]=0; return; }
      const edge=1.5+1.4*noise(x,y,6);
      weights[i]*=1-taper*Math.exp(-(d*d)/(edge*edge))*0.97;
    });
  }
  // 在稀疏區留下幾簇同行者與小片空白，密集前排則保留連續的質感。
  function fringe() {
    for (let i=0;i<weights.length;i++) {
      if (!weights[i]) continue;
      const x=i%width,y=Math.floor(i/width);
      const patch=noise(x,y,5)*.65+noise(x,y,12)*.35;
      const blend=1/(1+weights[i]*1.8);
      weights[i]*=1+blend*(Math.min(2.3,4.1*patch*patch)-1);
    }
  }
  function density(x,y) {
    if(x<x0 || x>=x0+width || y<y0 || y>=y0+height) return 0;
    return weights[index(Math.floor(x),Math.floor(y))];
  }
  function shoreWeight(i) {
    if (shore[i]===Infinity) return 1;
    const widthFactor=.6+.4*noise(i%width,Math.floor(i/width),11);
    const t=Math.max(0,Math.min(1,(shore[i]-shoreClearance)/(shoreFade*widthFactor)));
    return t*t*(3-2*t);
  }
  function sample() {
    const ids=[], rank=new Float32Array(weights.length*4);
    for (let i=0; i<weights.length; i++) {
      if (weights[i]<0.0001) continue;
      const x=i%width, y=Math.floor(i/width);
      const clusters=0.13+2.9*noise(x,y,3)**2+1.25*noise(x,y,10)**2;
      for (let k=0; k<4; k++) {
        const id=i*4+k;
        rank[id]=-Math.log(1-random(id+20260101))/(weights[i]*clusters);
        ids.push(id);
      }
    }
    ids.sort((a,b)=>rank[a]-rank[b]);
    return ids;
  }
  function position(id) {
    const i=id>>2;
    const x=x0+i%width, y=y0+Math.floor(i/width);
    // 將半公尺格交錯偏移，避免滿載時形成整齊的排隊條紋。
    const u=x+0.25+(id&1)*0.5, v=y+0.25+((id>>1)&1)*0.5;
    return [u+(random(id+17)-0.5)*0.31+0.08*Math.sin(v*2.3),
      v+(random(id+93)-0.5)*0.31+0.08*Math.cos(u*2.7)];
  }
  return {stroke,commit,exclude,spill,aisle,fringe,density,sample,position,
    clear:()=>{weights.fill(0);paint.clear();}};
}

export function newYear(field) {
  field.clear();
  // 以象山信義包的道路中線、廣場和舞台為定位基準。越靠近舞台，抽樣權重越高。
  const line=field.stroke;
  line(-728,766,-781,766,51,3.6);
  line(-719,766,-746,766,35,8);
  line(-762,766,-840,768,27,2);
  line(-829,769,-1018,782,16,0.42);
  line(-690,593,-687,716,12,0.64);
  line(-687,814,-685,945,12,0.56);
  line(-697,284,-690,589,13,1.12);
  line(-847,591,-320,581,13,0.86);
  line(-503,275,-498,585,11,0.8);
  line(-498,585,-488,943,10,0.33);
  line(-882,947,-331,938,12,0.37);
  line(-890,778,-886,1145,8,0.1);
  line(-846,741,-848,599,8,0.31);
  line(-780,710,-806,819,14,0.54);
  // 模擬路口兩側的零散群體和沿路延伸的尾端，避開舞台與中央通道。
  line(-846,770,-925,798,7,0.19);
  line(-698,595,-724,620,10,0.32);
  line(-688,592,-663,611,9,0.18);
  line(-692,584,-665,560,7,0.28);
  line(-777,733,-802,699,11,0.32);
  line(-759,797,-781,844,12,0.27);
  line(-721,741,-703,698,11,0.48);
  line(-725,789,-706,831,12,0.42);
  line(-502,280,-471,266,7,0.16);
  line(-698,294,-738,275,8,0.22);
  field.exclude(-711,735,-673,797);
  // 不等寬的支流逐段收細，末端留出零散的小群體。
  for (const [x,y,dx,dy] of [[-1018,782,-35,4],[-925,798,-36,16],[-781,844,-13,31],
    [-802,699,-17,-32],[-738,275,-42,-11],[-331,938,38,-3],[-320,581,33,2],
    [-471,266,31,3],[-886,1145,2,27],[-706,831,-10,39]]) {
    line(x,y,x+dx*.68,y+dy*.68,6,.14);
    line(x+dx*.55,y+dy*.55,x+dx,y+dy,3.8,.055);
  }
  field.spill();
  field.fringe();
  field.aisle(-797,-711,765.5);
}
