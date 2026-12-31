#version 300 es
precision highp float;
in vec2 uv;
out vec4 pixel;
uniform sampler2D startView,midView,endView,lowCloud,highCloud;
uniform int mode,steps;
uniform vec2 sun;
uniform float phase,tilt,lens;
const vec2 aspect=vec2(1.7777778,1.);
const vec3 gold=vec3(1.,.65,.30);
float sat(float x){return clamp(x,0.,1.);}
float rand(vec2 p){
 vec3 p3=fract(vec3(p.xyx)*.1031);
 p3+=dot(p3,p3.yzx+33.33);
 return fract((p3.x+p3.y)*p3.z);
}
float noise(vec2 p){
 vec2 l=floor(p),q=fract(p);
 q=q*q*(3.-2.*q);
 return mix(mix(rand(l),rand(l+vec2(1,0)),q.x),mix(rand(l+vec2(0,1)),rand(l+1.),q.x),q.y);
}
float stars(vec2 p,float h,float t){
 float value=0.;
 for(int i=0;i<3;i++){
  vec2 g=p*(42.+float(i)*66.);
  vec2 a=floor(g);
  float pick=rand(a+44.2);
  vec2 center=.12+.76*vec2(rand(a),rand(a+71.1));
  vec2 off=(fract(g)-center)/(1.+float(i)*1.4);
  float size=dot(off,off);
  if(pick>.91)value+=((pick-.91)*7.+.08)*(exp(-size*680.)+.11*exp(-size*44.))*(.80+.2*cos(t*18.+pick*1300.));
 }
 return value*smoothstep(.04,.49,h);
}
vec2 padded(vec2 p){return vec2((p.x-.5)/1.2+.5,p.y);}
vec4 clouds(sampler2D field,vec2 st,float t,float wind){
 vec2 p=st*aspect;
 vec2 e=vec2(noise(p*4.7+t*.34),noise(p*6.3-t*.33))-.5;
 vec2 q=p+e*.06;
 float drift=t*wind;
 vec2 move=vec2(drift*(.55+.59*(1.-st.y)),0.)+e*.028*t;
 move+=vec2(noise(q*22.-drift),noise(q*31.+drift))*.003*t;
 return texture(field,padded(st-move/aspect));
}
vec3 cloudHue(vec4 c,float dist,bool upper,float h,float t){
 float key=c.r,sky=c.g;
 float edge=pow(max(.0,1.-c.a),.58);
 float lit=clamp(key*.94+sky*.10+edge*.46,0.,1.);
 float warm=exp(-dist*2.55);
 vec3 base=vec3(.17,.155,.26),body=vec3(.64,.38,.44),top=vec3(1.,.47,.21);
 if(mode==1){base=vec3(.256,.20,.39);body=vec3(.66,.36,.57);top=vec3(1.,.60,.52);}
 if(mode==2){base=vec3(.057,.11,.168);body=vec3(.32,.42,.48);top=vec3(.99,.77,.51);}
 if(mode==3){base=vec3(.122,.19,.31);body=vec3(.37,.45,.53);top=vec3(.95,.64,.32);}
 if(mode==4){base=vec3(.035,.06,.146);body=vec3(.13,.19,.31);top=vec3(.54,.36,.47);}
 if(upper)body+=vec3(.086,.048,.025);
 vec3 color=mix(base,body,sat(sky*.65+lit*.4));
 color=mix(color,top,smoothstep(.19,.96,lit)*(.54+.62*warm));
 color+=vec3(1.,.78,.36)*max(0.,lit-.56)*(.22+warm*1.73);
 color+=vec3(.24,.08,.045)*warm*(.88-c.a*.42);
 if(mode==4)color=mix(base,body,.36*c.g)+vec3(.26,.08,.06)*exp(-6.*max(h,0.))*(1.-t);
 return color;
}
void main(){
 vec2 p=(uv-.5)*aspect;
 vec2 diff=(uv-sun)*aspect;
 float d=length(diff);
 float t=phase*2.-1.;
 float h=tilt-atan(2.*p.y*lens);
 float height=sat(h/.52);
 bool night=mode==4;
 vec3 top=vec3(.028,.25,.46),middle=vec3(.29,.61,.73),base=vec3(1.,.50,.26);
 if(mode==1){top=vec3(.25,.18,.46);middle=vec3(.79,.44,.65);base=vec3(.99,.66,.42);}
 if(mode==2){top=vec3(.06,.17,.25);middle=vec3(.25,.45,.52);base=vec3(.79,.74,.57);}
 if(mode==3){top=vec3(.027,.19,.39);middle=vec3(.25,.54,.69);base=vec3(1.,.63,.27);}
 if(night){top=vec3(.009,.025,.108);middle=vec3(.045,.16,.38);base=vec3(.86,.405,.29)*(1.-.43*phase);}
 vec3 sky=mix(base,middle,smoothstep(-.12,night?.32:.51,height));
 sky=mix(sky,top,smoothstep(.21,1.12,height));
 vec2 haze=p*vec2(1.4,4.8);
 float streak=noise(haze*vec2(3.,13.)+t*.3)*noise(haze*4.-t*.2);
 sky+=.052*streak;
 float aureole=exp(-d*4.6);
 if(night)sky+=stars(p+vec2(phase*.004,0.),h,t)*vec3(.89,.91,1.);
 else {
  sky=mix(sky,vec3(1.,.72,.365),aureole*.84);
  sky+=vec3(1.,.81,.49)*(.43*exp(-d*13.)+.69*exp(-d*48.)+1.5*(1.-smoothstep(.004,.008,d)));
 }
 float breeze=mode==2?.128:mode==4?.044:.096;
 vec4 high=clouds(highCloud,uv,t,-.046),low=clouds(lowCloud,uv,t,breeze);
 if(!night)sky=mix(sky,cloudHue(high,d,true,h,t),high.a*(mode==3?.28:.50));
 float density=low.a*(mode==3?.68:night?.49:1.);
 sky=mix(sky,cloudHue(low,d,false,h,t),density);
 // Trace the visible cloud openings along the solar radius in screen space.
 vec2 pos=uv;
 vec2 delta=(sun-uv)*.90/float(steps);
 float light=0.,weight=0.;
 if(!night){
  for(int i=0;i<32;i++){
   if(i>=steps)break;
   pos+=delta;
   vec2 shift=vec2(breeze*t*(.55+.59*(1.-pos.y))/aspect.x,0.);
   float cover=textureLod(lowCloud,padded(pos-shift),1.5).a;
   float weightHere=1.+float(i)*.035;
   light+=(1.-cover)*weightHere;weight+=weightHere;
  }
  light/=weight;
 }
 float fan=pow(light,1.65)*exp(-d*1.55);
 float beams=mode==2?.86:mode==1?.46:.23;
 // Thin, unresolved fragments inside the gap split it into individual shafts.
 vec2 axis=diff/max(d,.001);
 float streaks=noise(axis*12.+.95*t)*.7+noise(axis*41.+t*.7)*.24+noise(axis*109.+t)*.06;
 float shaftMask=smoothstep(.26,.68,streaks)*smoothstep(.03,.23,d);
 if(mode==1||mode==2){
  float aperture=mode==1?smoothstep(-.08,.34,-axis.y):smoothstep(-.25,.45,axis.y);
  float direction=mode==2?exp(-5.6*pow(abs(axis.x+.47-.11*t),2.)):1.;
  aperture*=direction;
  float stripe=(.19+.52*shaftMask)*aperture;
  float spread=exp(-d*.97)*(.34+.66*light);
  sky*=1.-.10*aperture*(1.-stripe)*spread;
  fan=fan*.48+spread*stripe*.85;
 }
 vec3 rays=vec3(1.,.75,.45)*fan*beams;
 sky+=rays*(1.-.56*density);
 float penetration=1.-texture(lowCloud,padded(sun-vec2(t*breeze*.56,0.))).a;
 if(!night)sky+=vec3(1.,.61,.27)*(.12+penetration)*(.48*exp(-d*9.)+.27*exp(-d*32.));
 vec4 view=mix(texture(midView,uv),texture(startView,uv),max(0.,-t));
 if(t>0.)view=mix(view,texture(endView,uv),t);
 vec3 ground=view.rgb;
 if(night){
  // Twilight loses diffuse light faster than warm, sheltered windows.
  float lit=smoothstep(.19,.62,ground.r);
  float block=rand(floor(uv*vec2(295.,155.)));
  float occupancy=smoothstep(block-.16,block+.14,.18+.72*phase);
  vec3 ambient=mix(vec3(.98,1.13,1.36),vec3(.54,.74,1.01),phase);
  vec3 lamps=vec3(1.05,.91,.75)+vec3(.23,.08,-.05)*occupancy;
  ground*=mix(ambient,lamps,lit);
  ground+=gold*lit*(.046+.11*occupancy)*smoothstep(.27,.70,ground.r);
 }else{
  float mask=sat(.12+.94*light);
  float shaft=texture(lowCloud,padded(vec2(uv.x*.56+.44*sun.x-breeze*t*.55,sun.y+.04))).a;
  float sunlit=mask*.62+.38*(1.-shaft);
  if(mode==2){
   float spot=exp(-28.*pow(abs(axis.x+.47-.11*t),2.));
   sunlit=sat(sunlit*.62+spot*(.42+.54*shaftMask));
   ground+=gold*spot*(.09+.11*shaftMask);
  }
  ground=pow(ground,vec3(1.1))*mix(vec3(.43,.48,.62),vec3(1.21,1.02,.86),sunlit);
  ground+=rays*(.13+.27*(1.-smoothstep(.54,.95,uv.y)));
  ground+=vec3(.32,.19,.09)*exp(-d*4.4)*(.41+penetration);
 }
 // Roll off the highlights without clipping a broad disk around the sun.
 if(!night)sky=min(sky,vec3(.77))+.27*(1.-exp(-max(sky-.77,vec3(0.))*3.9));
 vec3 col=mix(sky,ground,view.a);
 col*=1.03-.14*dot(p,p);
 col+=(rand(gl_FragCoord.xy)-.5)*.013;
 pixel=vec4(col,1.);
}
