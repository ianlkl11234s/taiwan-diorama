// Distances in the fixed film camera, clock in minutes. Both the road layer
// and the exposures use the same local time, even inside a single strip.
const common=`
precision highp float;
uniform float minute,span,shutter,decay;
const vec2 size=vec2(1280.,800.);
float clockAt(float x){
 float u=shutter>0.?(floor(min(.999999,x)*shutter)+.5)/shutter:x;
 return minute+span*(u-.5);
}
`
const vertex=`#version 300 es
`+common+`
layout(location=0) in vec4 xy;
layout(location=1) in vec3 timing;
layout(location=2) in vec2 code;
uniform bool stop;
out vec2 local;
flat out vec4 data;
flat out vec3 hue;
void main(){
 vec2 a=xy.xy/16.-256., b=xy.zw/16.-256.;
 float begin=timing.x/40., stay=timing.z/40.;
 float age=mod(clockAt(a.x/1280.)-begin,1440.);
 vec2 delta=b-a;
 float len=max(length(delta),.01);
 float duration=timing.y/40.;
 vec2 dir=delta/len;
 vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1);
 vec2 p;
 if(stop){
  float retire=age-stay;
  float life=(28.+1.28*stay)*decay;
  if(retire>min(550.,life*5.)){gl_Position=vec4(3,3,0,1);return;}
  float pulse=1.+.12*cos(age*.44+timing.y);
  float opacity=exp(-max(0.,retire)/life)*(1.-smoothstep(life*3.5,life*5.,retire));
  float trail=smoothstep(0.,6.,age);
  local=(q-.5)*18.;
  p=mix(a,b,trail)+local;
  data=vec4(life,retire,opacity*pulse,age);
 }else{
  float life=(27.+.42*stay)*decay;
  float limit=min(550.+stay,life*6.)+duration;
  // In slice mode a segment can straddle two different exposure times.
  float range=abs(span)*(abs(delta.x)+6.)/size.x;
  bool one=shutter==0.||clockAt((min(a.x,b.x)-3.)/1280.)==clockAt((max(a.x,b.x)+3.)/1280.);
  if(one&&age>limit+range&&age<1440.-range){gl_Position=vec4(3,3,0,1);return;}
  local=vec2(q.x*(len+6.)-3.,(q.y-.5)*6.);
  p=a+dir*local.x+vec2(-dir.y,dir.x)*local.y;
  data=vec4(begin,duration,len,life);
 }
 vec3 colors[4]=vec3[4](vec3(1.,.48,.126),vec3(.23,.72,1.),vec3(1.,.68,.21),vec3(1.,.22,.105));
 hue=colors[int(code.x)]*(code.y/160.);
 gl_Position=vec4(p/size*vec2(2,-2)+vec2(-1,1),0,1);
}`
const fragment=`#version 300 es
`+common+`
uniform bool stop;
uniform float width;
in vec2 local;
flat in vec4 data;
flat in vec3 hue;
out vec4 pixel;
void main(){
 vec3 glow;
 if(stop){
  float d=dot(local,local);
  float core=1./pow(1.+d/2.1,2.);
  float halo=.15/pow(1.+d/18.,2.);
  glow=hue*data.z*(core*(1.05+1.65*exp(-data.w))+halo);
 }else{
  float a=mod(clockAt(gl_FragCoord.x/width)-data.x,1440.);
  if(a>data.w*6.+data.y)discard;
  float fraction=min(1.,a/data.y);
  float end=data.z*fraction;
  float x=clamp(local.x,0.,end);
  float age=a-data.y*x/data.z;
  float line=.137*exp(-age/data.w)+.28*exp(-age/4.5)+.78*exp(-age/.82);
  vec2 off=local-vec2(x,0.);
  glow=hue*(line*.54*exp(-1.75*dot(off,off)));
  if(fraction<1.){
   off=local-vec2(end,0.);
   glow+=(hue+vec3(.63,.51,.34))*(2.2/pow(1.+dot(off,off)/2.8,2.));
  }
 }
 pixel=vec4(glow*.44,0.);
}`
const quad=`#version 300 es
out vec2 uv;
void main(){
 vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
 gl_Position=vec4(p*2.-1.,0.,1.);
 uv=p;
}`
const print=`#version 300 es
`+common+`
uniform sampler2D traces,atlas;
uniform float times[25],reveal;
in vec2 uv;
out vec4 pixel;
vec3 plate(int i){
 vec2 q=vec2(i%4,i/4);
 vec2 d=vec2(960.,600.);
 vec2 p=clamp(vec2(uv.x,1.-uv.y)*d,vec2(.5),d-.5);
 return texture(atlas,(q+p/d)/vec2(4.,6.)).rgb;
}
void main(){
 float t=mod(clockAt(uv.x)-240.,1440.)+240.;
 int i=0;
 for(int j=1;j<24;++j)if(t>=times[j])i=j;
 float w=(t-times[i])/(times[i+1]-times[i]);
 float v=1.-.88*dot(uv-.5,uv-.5);
 vec3 house=mix(plate(i),plate((i+1)%24),w)*v*.57*vec3(.94,.98,1.085);
 vec3 near=textureLod(traces,uv,0.).rgb;
 vec3 soft=textureLod(traces,uv,2.8).rgb;
 vec3 wide=textureLod(traces,uv,4.7).rgb;
 vec3 exposure=(near*1.4+soft*1.22+wide*.65)*2.25;
 vec3 light=(1.-exp(-exposure))*(.76+.24*v);
 vec3 dark=vec3(.016,.031,.067);
 float mask=1.-smoothstep(reveal-.001,reveal+.001,uv.x);
 vec3 base=mix(dark,dark*.64+house,mask);
 pixel=vec4(base+light*(1.-base*.9),1.);
}`

export async function setup(canvas,folder=''){
 const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,preserveDrawingBuffer:true})
 if(!gl||gl.getParameter(gl.MAX_TEXTURE_SIZE)<3840)throw Error('WebGL 2')
 const image=new Image()
 image.src=folder+'day.webp'
 const [info,bytes]=await Promise.all([fetch(folder+'day.json').then(r=>r.json()),fetch(folder+'paths.bin').then(r=>r.arrayBuffer()),image.decode()])
 if((info.lines+info.stops)*16!==bytes.byteLength||image.width!==3840||image.height!==3600)throw Error('Incomplete edition')
 function program(v,f,names){
  const p=gl.createProgram()
  for(const [type,src] of [[gl.VERTEX_SHADER,v],[gl.FRAGMENT_SHADER,f]]){
   const s=gl.createShader(type)
   gl.shaderSource(s,src)
   gl.compileShader(s)
   if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s))
   gl.attachShader(p,s);gl.deleteShader(s)
  }
  gl.linkProgram(p)
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p))
  const uniforms=Object.fromEntries(names.split(' ').map(n=>[n,gl.getUniformLocation(p,n)]))
  return {p,...uniforms}
 }
 const path=program(vertex,fragment,'minute span shutter decay width stop')
 const film=program(quad,print,'minute span shutter times reveal traces atlas')
 const buffer=gl.createBuffer()
 gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
 gl.bufferData(gl.ARRAY_BUFFER,bytes,gl.STATIC_DRAW)
 function layout(start){
  const vao=gl.createVertexArray()
  gl.bindVertexArray(vao)
  for(const [id,count,type,off] of [[0,4,gl.UNSIGNED_SHORT,0],[1,3,gl.UNSIGNED_SHORT,8],[2,2,gl.UNSIGNED_BYTE,14]]){
   gl.enableVertexAttribArray(id)
   gl.vertexAttribPointer(id,count,type,false,16,start*16+off)
   gl.vertexAttribDivisor(id,1)
  }
  gl.bindVertexArray(null)
  return vao
 }
 const streets=layout(0),gather=layout(info.lines)
 function texture(unit){
  gl.activeTexture(gl.TEXTURE0+unit)
  const tex=gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D,tex)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
  return tex
 }
 texture(1)
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,image)
 gl.useProgram(film.p)
 gl.uniform1i(film.atlas,1);gl.uniform1i(film.traces,0)
 gl.uniform1fv(film.times,[...info.frames,1680])
 const trace=texture(0)
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,canvas.width,canvas.height,0,gl.RGBA,gl.UNSIGNED_BYTE,null)
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
 const target=gl.createFramebuffer()
 gl.bindFramebuffer(gl.FRAMEBUFFER,target)
 gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,trace,0)
 if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Offscreen layer')
 let last=''
 return function draw({minute,span,shutter,decay,reveal}){
  const key=[minute,span,shutter,decay].join('/')
  function clock(pass){
   gl.useProgram(pass.p)
   gl.uniform1f(pass.minute,minute);gl.uniform1f(pass.span,span);gl.uniform1f(pass.shutter,shutter)
  }
  if(key!==last){
   gl.bindFramebuffer(gl.FRAMEBUFFER,target)
   gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT)
   gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE)
   clock(path);gl.uniform1f(path.decay,decay);gl.uniform1f(path.width,canvas.width)
   gl.uniform1i(path.stop,0);gl.bindVertexArray(streets)
   gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,info.lines)
   gl.uniform1i(path.stop,1);gl.bindVertexArray(gather)
   gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,info.stops)
   gl.bindVertexArray(null);gl.disable(gl.BLEND)
   gl.bindFramebuffer(gl.FRAMEBUFFER,null)
   gl.generateMipmap(gl.TEXTURE_2D)
   last=key
  }
  clock(film)
  gl.uniform1f(film.reveal,reveal===0?-.01:reveal===1?1.01:reveal)
  gl.drawArrays(gl.TRIANGLES,0,3)
 }
}
