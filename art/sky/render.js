// Camera coordinates follow the real miniature. East-positive azimuth, pitch up.
export function position(scene,phase){
  const a=scene.sun[phase<.5?0:1],b=scene.sun[phase<.5?1:2]
  const u=phase<.5?phase*2:phase*2-1
  const azimuth=a.azimuth+(b.azimuth-a.azimuth)*u,altitude=a.altitude+(b.altitude-a.altitude)*u
  const rad=Math.PI/180,theta=(azimuth-scene.az)*rad,e=altitude*rad,pitch=scene.pitch*rad
  const z=Math.cos(theta)*Math.cos(e),y=Math.sin(e)
  const scale=2*Math.tan(scene.fov*.5*rad)*(z*Math.cos(pitch)+y*Math.sin(pitch))
  return {azimuth,altitude,x:.5+Math.sin(theta)*Math.cos(e)/scale*9/16,y:.5-(y*Math.cos(pitch)-z*Math.sin(pitch))/scale}
}

export async function renderer(canvas){
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,preserveDrawingBuffer:true})
  if(!gl)throw Error('WebGL 2')
  const prog=gl.createProgram()
  function attach(type,source){
    const s=gl.createShader(type)
    gl.shaderSource(s,source)
    gl.compileShader(s)
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s))
    gl.attachShader(prog,s)
    gl.deleteShader(s)
  }
  attach(gl.VERTEX_SHADER,`#version 300 es
  out vec2 uv;
  void main(){
    vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
    uv=vec2(p.x,1.-p.y);
    gl_Position=vec4(p*2.-1.,0.,1.);
  }`)
  attach(gl.FRAGMENT_SHADER,await (await fetch('light.glsl')).text())
  gl.linkProgram(prog)
  if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog))
  gl.useProgram(prog)
  const u=Object.fromEntries(['mode','steps','tilt','lens','sun','phase'].map(n=>[n,gl.getUniformLocation(prog,n)]))
  const tex=['startView','midView','endView','lowCloud','highCloud'].map((name,i)=>{
    gl.uniform1i(gl.getUniformLocation(prog,name),i)
    const t=gl.createTexture()
    gl.activeTexture(gl.TEXTURE0+i)
    gl.bindTexture(gl.TEXTURE_2D,t)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
    return t
  })
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE)
  const load=async(scene,abort)=>{
    const names=[0,1,2,'layer0',scene.id==='blue'?'layer0':'layer1']
    const inputs=await Promise.all(names.map(async name=>{
      const image=new Image()
      image.src=scene.id+'-'+name+'.webp'
      await image.decode()
      return image
    }))
    if(abort())return
    inputs.forEach((img,i)=>{
      gl.activeTexture(gl.TEXTURE0+i)
      gl.bindTexture(gl.TEXTURE_2D,tex[i])
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img)
      gl.generateMipmap(gl.TEXTURE_2D)
    })
    gl.uniform1i(u.mode,['fire','veil','storm','tide','blue'].indexOf(scene.id))
    gl.uniform1f(u.tilt,scene.pitch*Math.PI/180)
    gl.uniform1f(u.lens,Math.tan(scene.fov*Math.PI/360))
  }
  function draw(scene,phase,lite){
    const sun=position(scene,phase)
    gl.viewport(0,0,canvas.width,canvas.height)
    gl.uniform1i(u.steps,lite?10:28)
    gl.uniform2f(u.sun,sun.x,sun.y)
    gl.uniform1f(u.phase,phase)
    gl.drawArrays(gl.TRIANGLES,0,3)
    return sun
  }
  return {load,draw}
}
