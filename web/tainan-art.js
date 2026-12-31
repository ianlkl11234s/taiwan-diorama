// 兩座美術館的原創示意模型。相對於各自基地錨點，東、北、上以公尺表示。
// 牆與透空構架不套用住宅窗格。玻璃採用既有 -1 建築暖光標記。
const chalk = [.88,.88,.83], stone = [.54,.53,.46], silver = [.65,.7,.69];
const glass = [.13,.23,.26], dark = [.075,.106,.118], ochre = [.58,.32,.145];
const rad = Math.PI / 180;
function site(sol,b,id,min,ground) {
  const [ox,oy]=b.lm_at || [b.rect.cx,b.rect.cy];
  const point=([u,v],z)=>[ox+u,oy+v,ground+z];
  function box(x,y,w,d,lo,hi,color,a=0,light=false) {
    sol.boxRot(ox+x,oy+y,a*rad,w,d,ground+lo,ground+hi,id,light?-1:0,ground,color);
  }
  function post(x,y,r,lo,hi,color=chalk,k=8) {
    sol.ngonFrustum(ox+x,oy+y,0,k,r,r,ground+lo,ground+hi,id,0,ground,color);
  }
  function beam([x,y],[u,v],w,lo,hi,color=chalk) {
    box((x+u)/2,(y+v)/2,Math.hypot(x-u,y-v),w,lo,hi,color,Math.atan2(v-y,u-x)/rad);
  }
  // Folded sheet or triangular truss. Both faces and cut edges cast shadows.
  function plate(a,b,c,z,t,color) {
    const p=[a,b,c].map(q=>point(q,z)), q=[a,b,c].map(q=>point(q,z-t));
    sol.tri(...p,id,0,ground,color);
    sol.tri(q[2],q[1],q[0],id,0,ground,color);
    for (let i=0;i<3;i++) {
      const j=(i+1)%3;
      sol.quad(q[i],q[j],p[j],p[i],id,0,ground,color);
    }
  }
  return {box,post,beam,plate,foot:min-ground-.55};
}

export function buildCanopyGallery(sol,b,id,min,ground) {
  const {box,post,beam,plate,foot}=site(sol,b,id,min,ground);
  // 一樓通透的玻璃大廳、內縮窗帶及高低錯落的白色展間。
  box(-5,2,73,54,foot,5.2,glass,-10,true);
  box(-5,2,76,57,5,5.6,chalk,-10);
  box(-3,2,33,31,5.55,17.4,glass,-10,true);
  box(-3,2,34,32,17.3,17.9,silver,-10);
  const rooms = [
    // x, y, length, width, angle, top
    [-42,1,43,18,-6,10.1], [-31,26,29,22,6,14.4], [-30,47,37,16,6,8.8],
    [-7,33,32,22,-17,18.1], [19,28,25,23,-18,13.5], [33,10,29,16,50,8.3],
    [40,1,48,11,-12,6.4], [25,-8,25,21,-12,16.5], [26,-29,25,24,32,11.5],
    [22,-45,14,26,0,6.7], [-1,-25,26,17,-18,13.7], [-18,-36,12,35,8,9.6],
    [-28,-14,28,15,-12,18.6], [-42,-13,26,12,12,6.3],
  ];
  for (const [x,y,w,d,a,h] of rooms) {
    box(x,y,w-2.6,d-2.6,foot,3.9,glass,a,true);
    box(x,y,w,d,3.8,h-.65,chalk,a);
    box(x,y,w-.8,d-.8,h-.7,h-.33,dark,a);
    box(x,y,w+.18,d+.18,h-.34,h,chalk,a);
    box(x,y,w-1.8,d-1.8,h,h+.09,silver,a);
    const c=Math.cos(a*rad),s=Math.sin(a*rad);
    for(let i=2;i<w-2;i+=3.3) {
      const u=i-w/2,v=1.23-d/2;
      box(x+c*u-s*v,y+s*u+c*v,.24,.36,foot,3.84,silver,a);
    }
  }
  // 南向階梯，兩側露台，玻璃中庭內的柱列。
  for(let i=0;i<10;i++) box(-3,-50+i*1.22,20,1.28,foot,.18+i*.36,stone);
  box(-3,-34.2,20,9.8,foot,3.52,stone);
  box(-2,-34,17,6.2,3.52,8.2,glass,0,true);
  box(-2,-34.5,18,7.6,8.15,8.6,chalk);
  for(let i=-4;i<=4;i++)box(-2+i*2,-37.2,.22,.36,3.52,8.2,silver);
  for(const side of [-1,1])box(-2+side*8.35,-37, .6,1,3.52,8.2,chalk);
  for(const [x,y] of [[-12,11],[9,11],[10,-10],[-12,-10]])post(x,y,.85,foot,22.7,silver);
  for(let i=-3;i<=3;i++)box(-3+i*3,-17,.33,1,3.52,16.9,silver);

  // 五角樹冠由五個扇區構成。每個扇區遞迴分割三次，孔洞能透視下方展間。
  const top=b.h, center=[-4,3];
  const corners=Array.from({length:5},(_,i)=>{
    const a=(6+72*i)*rad;
    return [center[0]+43*Math.cos(a),center[1]+43*Math.sin(a)];
  });
  const mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
  function leaf(a,b,c,depth) {
    if(!depth) {plate(a,b,c,top-.13,.42,chalk); return;}
    const ab=mid(a,b),bc=mid(b,c),ca=mid(c,a);
    leaf(a,ab,ca,depth-1);leaf(ab,b,bc,depth-1);leaf(ca,bc,c,depth-1);
    if(depth>=2) {
      for (const [from,to] of [[ab,bc],[bc,ca],[ca,ab]]) beam(from,to,.64,top-.95,top-.1);
    }
  }
  corners.forEach((a,i)=>{
    const c=corners[(i+1)%5], support=mid(center,a);
    post(...support,.66,foot,top-.8);
    beam(center,a,1.08,top-1.32,top-.03);
    beam(a,c,1.03,top-1.5,top);
    leaf(center,a,c,3);
  });
  return ground+top;
}

export function buildHeritageGallery(sol,b,id,min,ground) {
  const {box,post,foot}=site(sol,b,id,min,ground);
  // 原警察署沿街兩翼，轉角門廳、水平檐線和兩層直窗。翼後保留露天天井。
  function wing(x,y,length,width,a) {
    const c=Math.cos(a*rad),s=Math.sin(a*rad);
    function part(u,v,w,d,l,h,color,lit) {
      box(x+c*u-s*v,y+s*u+c*v,w,d,l,h,color,a,lit);
    }
    part(0,0,length,width,foot,9.6,ochre);
    part(0,0,length+.3,width+.3,foot,1.05,stone);
    part(0,0,length+.42,width+.42,4.8,5.12,stone);
    part(0,0,length+.76,width+.76,9.45,9.98,chalk);
    part(0,0,length-.36,width-.36,9.96,10.2,stone);
    const n=Math.floor(length/3.4);
    for(let i=0;i<n;i++) {
      const u=(i+.5)*length/n-length/2;
      for(const side of [-1,1]) {
        const v=side*width/2;
        for(const h of [1.55,5.82]) {
          part(u,v,1.72,.21,h,h+2.72,dark,i%4!==0);
          part(u,v,2.06,.54,h-.23,h,stone);
        }
      }
    }
  }
  wing(-1,-25.1,63,11,14);
  wing(-30,0,61,10,-95);
  post(-32,-31,6.4,foot,11.8,ochre,12);
  post(-32,-31,6.75,11.75,12.26,chalk,12);
  post(-32,-31,5.8,12.25,12.5,stone,12);
  box(-35.9,-35,4.15,.33,.2,4.35,glass,-41,true);
  box(-36.3,-35.3,6,3.9,4.32,4.76,chalk,-41);
  for(let i=-1;i<=1;i++)box(-36.3+1.5*i,-35.5-1.5*i,.84,.34,6.15,10.45,dark,-45,true);
  // 北、東側的新館，兩個玻璃連廊夾著舊館中庭。
  for(const [x,y,w,d,a,h] of [[-10,26,42,13,-5,b.h],[21,-4,14,33,-14,12.7]]) {
    box(x,y,w,d,foot,h-4,glass,a,true);
    box(x,y,w+.7,d+.7,h-4,h-.38,chalk,a);
    box(x,y,w,d,h-.38,h,stone,a);
    const c=Math.cos(a*rad),s=Math.sin(a*rad);
    for(let i=1;i<w;i+=2.6) {
      const u=i-w/2;
      box(x+c*u+s*d/2,y+s*u-c*d/2,.22,.39,foot,h-4,silver,a);
    }
    for(let j=1;j<d;j+=2.6) {
      const v=j-d/2;
      box(x-c*w/2-s*v,y-s*w/2+c*v,.37,.22,foot,h-4,silver,a);
    }
  }
  for(const [x,y,w,d,a] of [[-6,2,39,4,32],[8,9,4.2,23,-14]]) {
    box(x,y,w,d,foot,7.75,glass,a);
    box(x,y,w+.35,d+.35,7.72,8.2,silver,a);
  }
  return ground+b.h;
}
