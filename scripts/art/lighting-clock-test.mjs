// Render the real fragment functions. Check their output independently of fog,
// exposure, the camera, the weather and civil-time conversion in the viewer.
import {CLOCK_GLSL,FLOOR_GLSL} from '../../web/shop-lighting.js';
import {launchCloud} from './cloud.mjs';
import assert from 'node:assert/strict';
const browser=await launchCloud();
try{
  const page=await browser.newPage();
  const results=await page.evaluate(source=>{
    const canvas=document.createElement('canvas');
    canvas.width=256;canvas.height=1;
    const gl=canvas.getContext('webgl2',{antialias:false});
    const program=gl.createProgram();
    const shader=(type,text)=>{
      const s=gl.createShader(type);
      gl.shaderSource(s,'#version 300 es\nprecision highp float;\n'+text);
      gl.compileShader(s);
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
      gl.attachShader(program,s);
    };
    shader(gl.VERTEX_SHADER,`void main(){ gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.); }`);
    shader(gl.FRAGMENT_SHADER,source+`
      uniform float dark;
      uniform float kind;
      out vec4 frag;
      void main(){
        float id=floor(gl_FragCoord.x), room=mod(id*41.,251.)/251.;
        frag=vec4(shopLevel(kind*256.+id,dark),
          floorLight(2048.+id,mod(id,20.),room,dark,0.,.25),
          floorLight(1024.+id,mod(id,20.),room,dark,0.,.25),1.);
      }`);
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    function sample(h,type=1,dark=1){
      for(const [key,v] of Object.entries({dark,uLocalHour:h,kind:type})) gl.uniform1f(gl.getUniformLocation(program,key),v);
      gl.drawArrays(gl.TRIANGLES,0,3);
      const pixels=new Uint8Array(4*256);
      gl.readPixels(0,0,256,1,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      return [0,1,2].map(k=>pixels.filter((_,i)=>i%4===k).reduce((a,n)=>a+n,0)/(255*256));
    }
    return {noon:sample(12,1,0),dusk:sample(18,1,.3),evening:sample(19),late:sample(22.5),
      before:sample(23+59/60,2),midnight:sample(0,2),deep:sample(2.5),convenience:sample(2.5,3),
      restaurant:sample(22.5,2),market:sample(2.5,5),morning:sample(5.5,5),hospital:sample(2.5,6)};
  },CLOCK_GLSL+FLOOR_GLSL);
  console.table(results);
  const r=results;
  assert.deepEqual(r.noon,[0,0,0]);
  for(let k=0;k<3;k++){
    assert(r.dusk[k]>0 && r.dusk[k]<r.evening[k]);
    assert(r.evening[k]>r.late[k] && r.late[k]>r.deep[k] && r.deep[k]>0);
    assert(Math.abs(r.before[k]-r.midnight[k])<.01);
  }
  assert(r.late[2]>r.late[1]);
  assert(r.convenience[0]>.6 && r.hospital[0]>.45 && r.restaurant[0]>r.late[0]);
  assert(r.morning[0]>.6 && r.market[0]<.05);
  console.log('Staggered wake-up, midnight continuity, late shifts, essential services and early markets passed.');
}finally{await browser.close()}
