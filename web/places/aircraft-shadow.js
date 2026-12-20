import * as T from 'three';

// A local shadow pass avoids re-rendering the city's 4096² depth map for
// every taxi step. Metres in the aircraft parent's frame, nose toward +X.
export function aircraftShadows(root, sun) {
  const planes=[];
  root.traverse(o=>{ if (o.userData.spoil) planes.push(o); });
  const updates=planes.map(plane=>{
    const {length,span}=plane.userData.size ?? {length:39.5,span:35.8};
    const {main,nose,axle,radius}=plane.userData.dim ?? {main:2,nose:13.6,axle:2.9,radius:.46};
    const wide=length>50, prop=length<30;
    const track=wide ? main*.95 : prop ? 1.42 : 2.84;
    const size=Math.max(length,span)*1.6;
    const uniforms={
      size:{value:size}, aircraft:{value:new T.Vector3(length,span,prop ? .12 : .46)},
      wheels:{value:new T.Vector3(main,nose,track)}, offset:{value:new T.Vector2()},
      softness:{value:1}, alpha:{value:0}, contact:{value:0}, noseDown:{value:0},
    };
    const shade=new T.Mesh(new T.PlaneGeometry(size,size),new T.ShaderMaterial({
      transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
      uniforms,
      vertexShader:`varying vec2 local;
        uniform float size;
        void main(){local=(uv-.5)*vec2(size,-size);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 local;
        uniform vec3 aircraft,wheels;
        uniform vec2 offset;
        uniform float softness,alpha,contact,noseDown;
        void main(){
          vec2 q=local-offset;
          float x=q.x,z=abs(q.y),l=aircraft.x,b=aircraft.y;
          float body=length(vec2(max(abs(x)-l*.435,0.),z))-l*.051;
          float wing=max(abs(x+aircraft.z*z-l*.035)-l*(.092-.14*z/b),z-b*.50);
          float tail=max(abs(x+l*.375+z*.39)-l*.043+z*.10,z-b*.19);
          float d=min(body,min(wing,tail));
          float blur=max(softness,.65*fwidth(d));
          float a=alpha*(1.-smoothstep(-blur,blur,d));
          float rear=length((vec2(local.x,abs(local.y))-vec2(-wheels.x,wheels.z))/vec2(1.4,1.));
          float front=length(local-vec2(wheels.y,0.))/max(.01,noseDown);
          float feet=1.-smoothstep(.04,.42+wheels.z*.23,min(rear,front));
          float belly=length(vec2(max(abs(local.x)-l*.32,0.),local.y));
          float ao=1.-smoothstep(0.,l*.125,belly);
          gl_FragColor=vec4(.055,.065,.075,min(.68,a+contact*(.44*feet+.19*ao)));
        }`,
    }));
    shade.name='aircraft-shadow';
    shade.rotation.order='YXZ';
    shade.rotation.x=-Math.PI/2;
    shade.renderOrder=-1;
    plane.parent.add(shade);
    // Prevent a second, stale silhouette in the cached city shadow map.
    plane.traverse(o=>{if(o.isMesh)o.castShadow=false;});
    const yaw=plane.parent.rotation.y;
    return (night,exag)=>{
      const p=plane.position, pitch=plane.rotation.z;
      // The aircraft may transition between runway, taxiway and apron. Infer
      // the local contact plane from its wheel pose instead of assuming every
      // airport surface is the OSM runway's 0.195 m top.
      const contactY=p.y-radius-axle*Math.cos(pitch)-main*Math.sin(pitch);
      const floorY=plane.userData.groundY ?? .195;
      const height=Math.max(0,contactY-floorY);
      shade.visible=plane.visible && height<75;
      if (!shade.visible) return;
      const a=yaw+plane.rotation.y, c=Math.cos(a), s=Math.sin(a);
      const k=Math.min(size*.21,p.y*exag/Math.max(sun.y,.27));
      uniforms.offset.value.set(-k*(sun.x*c-sun.z*s),-k*(sun.x*s+sun.z*c));
      uniforms.softness.value=.55+length*.012+height*.13;
      uniforms.alpha.value=(.38-.28*night)*(1-T.MathUtils.smoothstep(height,0,75));
      uniforms.contact.value=1-T.MathUtils.smoothstep(height,0,2);
      uniforms.noseDown.value=1-T.MathUtils.smoothstep((nose+main)*Math.sin(pitch),0,1.2);
      // Keep the projection above every thin pavement and paint layer. Its
      // perceived elevation comes from the shader offset, not this carrier.
      shade.position.set(p.x,.32,p.z);
      shade.rotation.y=plane.rotation.y;
    };
  });
  return (night,exag)=>{for(const update of updates)update(night,exag);};
}
