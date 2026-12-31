function nightWalk(ctx,geo){
const {streets,blocks,river}=geo, W=1440,H=810, PI=Math.PI, tau=2*PI, {sin,cos,sqrt,pow,exp,hypot,atan2,floor,min,max}=Math
const smooth=(a,b,x)=>{x=min(1,max(0,(x-a)/(b-a)));return x*x*(3-2*x)}
const rand=s=>()=>((s=Math.imul(s,1664525)+1013904223>>>0)/4294967296)
const r=rand(10233)
function ground(){let c=document.createElement('canvas');c.width=W;c.height=H;return c.getContext('2d',{willReadFrequently:true})}
const g=ground(),u=ground(),f=ground(),gl=ground();f.canvas.width=gl.canvas.width=480;f.canvas.height=gl.canvas.height=270
const shape=(c,pts)=>{c.beginPath();for(let [x,y] of pts)c.lineTo(x,y)}
function spot(c,x,y,d,col,opacity){
 const z=c.createRadialGradient(x,y,0,x,y,d)
 z.addColorStop(0,col);z.addColorStop(1,col.slice(0,7)+'00')
 c.globalAlpha=opacity;c.fillStyle=z;c.fillRect(x-d,y-d,d*2,d*2);c.globalAlpha=1
}
g.fillStyle='#10101b';g.fillRect(0,0,W,H)
for(let a of blocks){
  shape(g,a);g.closePath()
  g.fillStyle=['#17202a','#232530','#1b212b','#1d2027','#101522'][floor(r()*5)]
  g.fill();g.strokeStyle='#0b101d';g.lineWidth=1.2;g.stroke()
  g.strokeStyle='#a5866244';g.lineWidth=.7;g.stroke()
}
for(const [w,pts] of streets) {
 shape(g,pts);g.lineWidth=w*.78;g.strokeStyle='#050b16';g.stroke()
 g.strokeStyle='#d3b69541';g.lineWidth=.65;g.stroke()
 for(let i=1;i<pts.length;i++){
  let [x,y]=pts[i-1],[X,Y]=pts[i],d=hypot(x-X,y-Y)
  for(let j=0;j<d;j+=1.8+r()*6){
    const k=j/d,z=(r()<.5?1:-1)*(r()*6+w*.5)
    g.fillStyle=r()>.8?'#fdb76589':'#dbb59144'
    g.fillRect(x+(X-x)*k+z*(Y-y)/d,y+(Y-y)*k-z*(X-x)/d,.7+r()*1.7,1+r()*1.9)
  }
 }
}
shape(g,river);g.closePath();g.fillStyle='#060e1c';g.fill()
g.lineWidth=2;g.strokeStyle='#cfab7255';g.stroke()
g.save();g.clip()
spot(g,530,520,640,'#134051',.48)
function course(x,j){return j+.36*x+62*sin(j*.011+x*.005)+38*sin(.009*x-j*.004)+28*cos(x*.0041+j*.02)}
for(let k=0;k<2350;k++){
 let b=r()*1280-510,s=r()*1550-120,m=s+12+380*r(),w=.5+3*r()
 g.beginPath()
 for(let x=s;x<m;x+=5)g.lineTo(x,course(x,b)+w*sin(.03*x+b))
 g.strokeStyle=r()>.93?'#d6b28b37':'#79bec52b';g.lineWidth=.12+r()*.73;g.stroke()
}
g.restore()
for(let i=0;i<145000;i++){
 g.fillStyle=r()<.5?'#fdeec41b':'#00031338'
 g.fillRect(r()*W,r()*H,.4+r(),.4+r())
}
const streetsInMotion=streets.flatMap(([width,a])=>{
 let path=[],L=0
 for(let [x,y] of a){
 if(path.length)L+=hypot(x-path.at(-1).x,y-path.at(-1).y)
 path.push({x,y,d:L})
 }
 path.reverse()
 return L<15?[]:Array.from({length:Math.ceil(L/66)},()=>({path,len:L,phase:r(),offset:(r()-.5)*width,bright:r(),speed:floor(r()*2)+1}))
})
let nodes=[],byPos=new Map()
function get(p){
 let s=p.join(',')
 if(!byPos.has(s)){byPos.set(s,nodes.length);nodes.push({x:p[0],y:p[1],edges:[]})}
 return byPos.get(s)
}
for(let [,a] of streets)for(let j=1;j<a.length;j++){
 let l=get(a[j-1]),h=get(a[j]);if(l===h)continue
 let d=hypot(nodes[l].x-nodes[h].x,nodes[l].y-nodes[h].y)
 nodes[l].edges.push([h,d]);nodes[h].edges.push([l,d])
}
// Reconnect map segments whose endpoints nearly touch.
for(let i=0;i<nodes.length;i++){
 let a=nodes[i];if(a.edges.length>1)continue
 let k=-1,dist=15
 for(let j=0;j<nodes.length;j++){
 let b=nodes[j],d=hypot(b.x-a.x,b.y-a.y)
 if(j!==i&&d<dist&&!a.edges.some(([q])=>q===j)){k=j;dist=d}
 }
 if(k>=0){a.edges.push([k,dist]);nodes[k].edges.push([i,dist])}
}
const inside=p=>p.x>5&&p.y>5&&p.x<W-5&&p.y<H-5
function flood(pos){
 for(let a of nodes){a.d=Infinity;a.to=null}
 let stack=[pos];pos.d=0
 while(stack.length){
 let a=stack.pop()
 for(let [k,e] of a.edges){let b=nodes[k];if(b.d>a.d+e){b.d=a.d+e;b.to=a;stack.push(b)}}
 }
}
let connected=[],seen=new Set()
for(let n of nodes)if(!seen.has(n)){
 flood(n);let s=nodes.filter(k=>isFinite(k.d));s.forEach(k=>seen.add(k))
 s=s.filter(inside);if(s.length>connected.length)connected=s
}
let center,walks=[]
function gather(x,y){
 let d=a=>hypot(a.x-x,a.y-y)
 center=connected.reduce((a,b)=>d(a)<d(b)?a:b)
 flood(center)
 let rr=rand(1441),origins=connected.filter(a=>a.d>65&&a.d<2200)
 walks=Array.from({length:580},(_,k)=>{
 let a=origins[floor(rr()*origins.length)],path=[a]
 while(a.to){a=a.to;path.push(a)}
 return {path,len:path[0].d,phase:rr(),speed:.63+.37*rr(),offset:(rr()-.5)*9,bright:rr(),k}
 })
 return [center.x,center.y,connected.length]
}
gather(902,413)
function point(w,d){
 const a=w.path;let i=0,j=a.length-1
 while(j-i>1){let m=(i+j)>>1;if(d>a[m].d)j=m;else i=m}
 let p=a[i],q=a[j],v=max(0,min(1,(p.d-d)/(p.d-q.d))),o=w.offset/(p.d-q.d)
 return [p.x+v*(q.x-p.x)-(q.y-p.y)*o,p.y+v*(q.y-p.y)+(q.x-p.x)*o]
}
const flow=Array.from({length:2900},()=>[r(),r()*1350-540,r(),r(),r()])
const flecks=Array.from({length:2900},()=>[r()*tau,r(),r(),r(),r()])
function draw(t){
 const T=t*tau
 let x=center.x,y=center.y,prayer=smooth(.12,.49,t)*smooth(.91,.62,t),stay=smooth(.38,.58,t)*smooth(.87,.66,t)
 ctx.drawImage(g.canvas,0,0)
 ctx.fillStyle='rgba(4,6,16,'+(.05+stay*.39)+')';ctx.fillRect(0,0,W,H)
 u.clearRect(0,0,W,H);u.save()
 shape(u,river);u.closePath();u.clip()
 for(const [a,b,c,d,e] of flow){
  let xx=(a*1700+t*1700)%1700-180, yy=course(xx,b)
  let l=(.15+d*d)*(.42+.21*sin(T*3+a*200))
  u.globalAlpha=l;u.strokeStyle=e>.86?'#fbc892':'#8bd5eb';u.lineWidth=.38+1.2*c
  u.beginPath();let len=1+pow(c,6)*72
  for(let i=0;i<len+5;i+=5)u.lineTo(xx-i,course(xx-i,b))
  u.stroke()
 }
 u.restore()
 const R=12+55*prayer+16*stay+3*sin(3*T)
 u.lineCap='round'
 for(let w of streetsInMotion){
 let t0=(w.phase+t*w.speed)%1,d=t0*w.len
 let [a,b]=point(w,d),[l,h]=point(w,d-12-w.bright*17)
 let alpha=sin(t0*PI)*(.95-.79*stay)
 u.globalAlpha=alpha;u.fillStyle='#ffd99d';u.fillRect(a-1,b-1,2.2,2.2)
 u.strokeStyle=w.bright<.16?'#93d8ff':'#f9ad55'
 u.globalAlpha=alpha*.62;u.lineWidth=1.34;u.beginPath();u.moveTo(a,b);u.lineTo(l,h);u.stroke()
 }
 for(let w of walks){
 let local=(w.phase+t*(w.k%2?1:2))%1,inbound=w.k%3!==0
 let dist=(inbound?1-local:local)*w.len
 let intensity=1-Math.abs(local-.5)*2
 let closing=smooth(.09+w.phase*.18,.49+w.phase*.11,t),reopen=smooth(.62+w.phase*.12,1,t)
 let p=closing*(1-reopen),move=(inbound?1:-1)*(1-p)+2*p*(1-reopen*3)
 let D=dist*(1-p)+p*(R+5+18*w.bright)
 let span=(12+w.bright*w.bright*135)*(.4+.6*w.speed)*(1-.76*stay)
 u.strokeStyle=w.k%5===0?'#91cede':w.k%4===2?'#f26e36':'#ffca77'
 for(let z=0;z<6;z++){
  let [px,py]=point(w,D+span*move*z/6),[qx,qy]=point(w,D+span*move*(z+1)/6)
  if(hypot(px-x,py-y)<R||hypot(qx-x,qy-y)<R)continue
  u.globalAlpha=(1-z/6)*(.08+.22*w.bright)*intensity*(.63+.37*prayer)
  u.lineWidth=.48+w.bright*.93;u.beginPath();u.moveTo(px,py);u.lineTo(qx,qy);u.stroke()
  if(z===0){u.fillStyle='#ffedc3';u.globalAlpha=intensity*.61;u.fillRect(px-1,py-1,2.4,2.4)}
 }
 }
 u.globalAlpha=1
 if(prayer>.002){
 for(const [a,b,c,d,e] of flecks){
  let h=a+T*(e>.3?1:-1),q=R+pow(c,3)*(24+132*(1-stay))+4*sin(h*5+T)+7*d
  u.globalAlpha=prayer*(.15+.85*b)*(.7+.28*sin(a*39+T*4))
  u.strokeStyle=e<.1?'#cef4ff':c>.53?'#ff8b38':'#ffdd8b';u.lineWidth=.4+1.1*d
  u.beginPath();u.arc(x,y,q,h,h+.001+pow(b,9)*.12);u.stroke()
 }
 u.globalAlpha=1
 }
 ctx.save();ctx.globalCompositeOperation='lighter'
 ctx.drawImage(u.canvas,0,0)
 f.clearRect(0,0,W,H);f.drawImage(u.canvas,0,0,480,270)
 for(const [size,opacity] of [[1.5,1],[6,.81],[18,.47]]){
 gl.clearRect(0,0,480,270);gl.filter='blur('+(size/3)+'px)';gl.drawImage(f.canvas,0,0);ctx.globalAlpha=opacity;ctx.drawImage(gl.canvas,0,0,480,270,0,0,W,H)
 }
 ctx.restore()
 if(prayer>.002){
 ctx.save();ctx.globalAlpha=prayer;ctx.beginPath();ctx.arc(x,y,R-1,0,tau);ctx.fillStyle='#050813';ctx.fill()
 ctx.lineWidth=.65;ctx.strokeStyle='#ffdb97';ctx.stroke();ctx.restore()
 }
}
return {draw,gather}
}
