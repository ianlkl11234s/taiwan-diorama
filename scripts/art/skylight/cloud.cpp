// Plane-parallel light transport through a finite 3-D density field.
// World axes = right, up and forward from the local, level eye. One unit ~ 2 km.
// Output stores integrated sun visibility, diffuse light, optical depth and coverage.
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstdint>
#include <vector>
using namespace std;
constexpr float rad=M_PI/180;
inline float sat(float x){return clamp(x,0.f,1.f);}
inline float lerp(float a,float b,float t){return a+(b-a)*t;}
inline float smooth(float x){x=sat(x);return x*x*(3-2*x);}
inline float step(float a,float b,float x){return smooth((x-a)/(b-a));}
static float lattice[128*128*128];
inline float sample(int x,int y,int z){return lattice[(x&127)+((y&127)<<7)+((z&127)<<14)];}
float noise(float x,float y,float z){
 int i=floorf(x),j=floorf(y),k=floorf(z);
 x=smooth(x-i);y=smooth(y-j);z=smooth(z-k);
 auto plane=[&](int z){
  return lerp(lerp(sample(i,j,z),sample(i+1,j,z),x),lerp(sample(i,j+1,z),sample(i+1,j+1,z),x),y);
 };
 return lerp(plane(k),plane(k+1),z);
}
float fbm(float x,float y,float z,int n){
 float sum=0,amp=.55;
 for(int i=0;i<n;i++){
   sum+=noise(x,y,z)*amp;
   float u=x*1.62+z*1.22;
   z=z*1.62-x*1.22;x=u+17;y=y*2.04-5; amp*=.55;
 }
 return sum;
}
int mode,layer;
float sx,sy;
float density(float x,float y,float z){
 float stretch=mode==0?1.f:mode==2?.64f:.49f;
 if(layer)stretch*=.57f;
 float base=(mode==2?.58f:mode==1?.38f:.26f)+(layer?.21f:0.f);
 float u=y-base;
 if(mode==0){
   u-=.14f+.14f*noise(x*1.88f,z*1.5f,3.7f)+.076f*fbm(x*5.7f,z*5.1f,51.f,4);
   if(!layer) u-=.17f*noise(x*.78f,z*.84f,2.3f);
 }
 if(u<-.19f||u>1.7f)return 0;
 float a=mode==0?1.7f:2.2f;
 float X=x*a,Y=u*a/stretch,Z=z*a;
 float n=noise(X,Y,Z);
 float height=u/stretch;
 float d=.15f-height*.48f-2.8f*max(0.f,-height)
    +.45f*noise(.85f*X,.67f*Y,.83f*Z)+.32f*n;
 if(mode==0)d-=layer?.025f:.195f;
 if(mode==2)d+=.22f;
 if(mode==1)d-=.065f;
 if(mode==3)d-=.155f;
 if(mode==4)d-=.18f;
 if(layer)d-=.065f;
 // Gaps are proper shafts through the volume and cast shadows downstream.
 float dx=x-sx*z,dy=y-sy*z;
 if(mode==2)d-=.88f*step(.68f,.14f,sqrtf(dx*dx+dy*dy*3.f));
 if(mode==1||mode==3)d-=.44f*step(.58f,.07f,abs(dx+dy*.44f));
 if(mode==0)d-=.22f*step(.47f,0.f,abs(dx));
 if(d<-.55f)return 0;
 float e=fbm(X*2.14f,Y*2.14f,Z*2.14f,5);
 d+=e*.50f-.06f;
 d*=step(-.18f,-.06f,u);
 return step(0,.27f,d)*step(.7f,1.16f,z)*step(5.6f,4.9f,z)*step(2.98f,2.4f,abs(x));
}
struct Voxel{float rho,direct,ambient;};
constexpr int NX=768,NY=282,NZ=420;
constexpr float DX=6.f/NX,DY=2.25f/NY,DZ=5.6f/NZ;
vector<Voxel> field(NX*NY*NZ);
inline Voxel *slice(int k){return field.data()+NX*NY*k;}
inline float bilinear(float a,float b,float c,float d,float u,float v){
 return lerp(lerp(a,b,u),lerp(c,d,u),v);
}
inline float light(Voxel *p,float u,float v){
 return bilinear(p->direct,p[1].direct,p[NX].direct,p[NX+1].direct,u,v);
}
int main(int argc,char**argv){
 if(argc!=10)return 2;
 mode=atoi(argv[1]);layer=atoi(argv[2]);
 uint32_t seed=atoi(argv[3]);
 int W=atoi(argv[4]),H=atoi(argv[5]);
 float scale=tanf(atof(argv[6])*rad*.5f),tilt=atof(argv[7])*rad;
 sx=tanf(atof(argv[8])*rad);sy=tanf(atof(argv[9])*rad)/cosf(atof(argv[8])*rad);
 if(mode==4){sx=.3f;sy=.04f;}
 for(float &a:lattice){seed=seed*1664525u+1013904223u;a=(seed>>8)/8388608.f-1;}
 float ext=(layer?5.f:mode==2?17.f:11.f)*DZ;
 #pragma omp parallel for schedule(dynamic,4)
 for(int k=0;k<NZ;k++){
  Voxel *p=slice(k);
  for(int i=0;i<NX;i++){
   float amb=1;
   for(int j=NY-1;j>=0;j--){
    float d=density((i-NX/2)*DX,j*DY,k*DZ);
    auto &vox=p[j*NX+i];
    vox.rho=d;vox.ambient=amb;amb*=1-.048f*d;
   }
  }
 }
 int ix=floorf(sx*DZ/DX),iy=floorf(sy*DZ/DY);
 float fx=sx*DZ/DX-ix,fy=sy*DZ/DY-iy;
 for(int k=NZ-1;k>=0;k--){
  Voxel *p=slice(k);
  for(int j=0;j<NY;j++)for(int i=0;i<NX;i++,p++){
   float in=1;
   if(k+1<NZ&&unsigned(i+ix)<NX-1&&unsigned(j+iy)<NY-1)
    in=light(p+NX*NY+iy*NX+ix,fx,fy);
   p->direct=in*expf(-ext*p->rho);
  }
 }
 vector<unsigned char> bytes(W*H*4);
 #pragma omp parallel for schedule(dynamic,2)
 for(int j=0;j<H;j++)for(int i=0;i<W;i++){
  float y=(H-1-2*j)*scale/H,x=(2*i+1-W)*scale/H;
  float z=cosf(tilt)-y*sinf(tilt);
  y=(y*cosf(tilt)+sinf(tilt))/z;x/=z;
  float kx=x*DZ/DX,ky=y*DZ/DY;
  float T=1,L=0,A=0,R=0;
  if(y>0)for(int k=50;k<NZ&&T>.003f;k++){
   float u=k*kx+NX*.5f,v=k*ky;
   int a=floorf(u),b=floorf(v);
   if(unsigned(a)>=NX-1||unsigned(b)>=NY-1)break;
   u-=a;v-=b;
   Voxel *p=slice(k)+a+b*NX;
   float rho=bilinear(p[0].rho,p[1].rho,p[NX].rho,p[NX+1].rho,u,v);
   if(!rho)continue;
   float w=T*(1-expf(-ext*rho));
   L+=w*light(p,u,v);
   A+=w*bilinear(p[0].ambient,p[1].ambient,p[NX].ambient,p[NX+1].ambient,u,v);
   R+=w*k/NZ;T-=w;
  }
  float m=1/max(.0001f,1-T);
  auto dst=bytes.data()+4*(j*W+i);
  dst[0]=roundf(255*sat(sqrtf(L*m)));dst[1]=roundf(255*sat(A*m));
  dst[2]=roundf(255*sat(R*m));dst[3]=roundf(255*sat(1-T));
 }
 return fwrite(bytes.data(),4,W*H,stdout)==size_t(W*H)?0:1;
}
