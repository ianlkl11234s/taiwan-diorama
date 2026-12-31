import {lowRoof} from '../../../web/lowroof.js';

// Fingerprint ordered decimetre coordinates in this exact Worker frame.
// Changing even the starting corner requires another inspection.
export const signature=b=>b.rings.flat(2).reduce((h,n)=>Math.imul(h^Math.round(n*10),16777619)>>>0,2166136261);
const stone=[1,1,1], slate=[70/255,82/255,94/255], brick=[164/255,75/255,60/255];

export function porchPlan(list,feats,reserved){
  const sections=[];
  function match(role,filter,h,key){
    const candidates=list.filter(filter);
    const b=candidates[0],bid=list.indexOf(b);
    if(candidates.length!==1 || b.h!==h || b.rings.length!==1 || b.rings[0].length!==4 ||
      signature(b)!==key || b.lm || b.manual || b.special || b.review || b.min_h || b.school ||
      b.arcade || b.t || b.refinement || b.evidenceBuilder || b.split || b.hip || (b.low && role!=='link') ||
      feats.tanks.some(t=>t[4]===bid) || b.rings[0].some(([x,y])=>reserved(x,y)))
      throw Error('Unreviewed entrance '+role);
    sections.push({role,id:b.id,bid,h,key,source:b.src,mode:'procedural'});
    return bid;
  }
  const host=id=>b=>b.id===id && b.src==='ov_osm_gba' && b.on===undefined;
  const link=match('link',host(14051033051768),7.6,2596293524);
  if(list[link].low && Math.abs(list[link].low.low-.47192449)>.001) throw Error('Changed link roof');
  const porch=match('porch',host(14051033051765),5.5,337635428);
  const cap=match('cap',b=>b.on===porch && b.src==='roof_add',3,871069548);
  if(cap<=porch || list.some((b,i)=>[link,porch,cap].includes(b.on) && i!==cap))
    throw Error('Unexpected entrance dependency');
  return sections;
}

// Use the existing four corners of each volume, including the procedural
// roof addition. No new building, footprint, roof datum or object ID.
export function entrance(role,sol,b,bid,min,base){
  const ring=b.rings[0],top=base+b.h;
  const quad=(a,c,d,e,col)=>sol.quad(a,c,d,e,bid,0,base,col);
  const cx=ring.reduce((s,p)=>s+p[0],0)/4,cy=ring.reduce((s,p)=>s+p[1],0)/4;
  const level=(z,k)=>ring.map(([x,y])=>[cx+k*(x-cx),cy+k*(y-cy),base+z]);
  function tier(z,h,col,k=1,l=k){
    const a=level(z,k),c=level(h,l);
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      quad(a[i],a[j],c[j],c[i],col);
    }
    quad(...c,col);
  }
  if(role==='cap'){
    tier(-.2,.55,stone);
    tier(.55,2.75,slate,1,.56);
    tier(2.75,3,stone,.56);
  }else if(role==='link'){
    tier(min-base-.6,5.15,stone);
    tier(5.15,6.85,brick);
    // Replay the viewer's existing pitched roof on the connector.
    tier(6.85,b.h-(b.low?.low??0),stone);
    if(b.low) lowRoof(sol,b.low,top,bid,b.h,base);
  }else{
    tier(min-base-.6,.18,stone);
    tier(4.58,4.95,stone,1.04);
    tier(4.95,5.26,brick);
    tier(5.26,5.5,stone,1.06);
    quad(...level(4.58,1.04).reverse(),stone);
    // Open arches on all four sides with real depth at the spring line.
    ring.forEach(([x,y],i)=>{
      const [X,Y]=ring[(i+1)%4],L=Math.hypot(X-x,Y-y),dx=(X-x)/L,dy=(Y-y)/L;
      const at=(s,t,z)=>[x+s*dx-t*dy,y+s*dy+t*dx,base+z];
      const n=Math.round(L/4),w=(L-.72)/n;
      for(let j=0;j<n;j++){
        const s=j*w;
        const foot=(z,k)=>[[0,0],[k,0],[k,k],[0,k]].map(([u,v])=>at(s+u,v,z));
        const block=(z,h,k)=>{
          const a=foot(z,k),c=foot(h,k);
          for(let m=0;m<4;m++)quad(a[m],a[(m+1)%4],c[(m+1)%4],c[m],stone);
          quad(...c,stone);
        };
        block(.18,.92,.81);block(.92,4.6,.72);
        const path=(k,t,upper)=>{
          const a=Math.PI*k/8,R=(w-.72)/2;
          return at(s+.72+R*(1-Math.cos(a)),t,upper?4.6:2.6+R*Math.sin(a));
        };
        for(let m=0;m<8;m++){
          const A=path(m,0),B=path(m+1,0),C=path(m+1,.72),D=path(m,.72);
          quad(A,B,path(m+1,0,true),path(m,0,true),stone);
          quad(C,D,path(m,.72,true),path(m+1,.72,true),stone);
          quad(A,D,C,B,stone);
        }
      }
    });
  }
  return top;
}
