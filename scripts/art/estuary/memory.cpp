#include <cmath>
#include <cstdlib>
#include <algorithm>
#include <cstdio>
#include <vector>
#include <fstream>
using namespace std;
constexpr int W=1440,H=810,Y=414;
using F=float;
struct C{
 F r,g,b;
 C operator+(C c)const{return {r+c.r,g+c.g,b+c.b};}
 C operator*(F n)const{return {r*n,g*n,b*n};}
 C operator*(C n)const{return {r*n.r,g*n.g,b*n.b};}
};
F sat(F x){return min(1.f,max(0.f,x));}
F sm(F a,F b,F x){F t=sat((x-a)/(b-a));return t*t*(3-2*t);}
F sq(F x){return x*x;}
C mix(C x,C y,F f){return x*(1-f)+y*f;}
F rn(unsigned x){x^=x>>16;x*=0x7feb352d;x^=x>>15;x*=0x846ca68b;x^=x>>16;return x/4294967296.f;}
constexpr int N=512;
F g[N*N];
F noise(F x,F y){
 int i=floorf(x),j=floorf(y);F u=x-i,v=y-j;u=u*u*(3-2*u);v=v*v*(3-2*v);
 int a=i&511,b=(i+1)&511,c=(j&511)*512,d=((j+1)&511)*512;
 return (g[a+c]*(1-u)+g[b+c]*u)*(1-v)+(g[a+d]*(1-u)+g[b+d]*u)*v;
}
struct Block{F a,b,base,top,d;int floors;};
int coast[W]; F sx[576],sy[576],minute[576],fog[H][W],ridge[4][W];
vector<Block> town;
C im[H][W],midnight[Y][W];
unsigned char out[H][W][3];
F t,day,sunrise,sunX,sunY,seconds,shipX,wave;
C apricot={255,139,58},lamp={255,201,109};
void box(F x,F y,F a,F b,C c,F opacity=1){
 for(int v=max(0,(int)floorf(y));v<min((int)ceilf(b),H);v++)
 for(int u=max(0,(int)floorf(x));u<min((int)ceilf(a),W);u++)
   im[v][u]=mix(im[v][u],c,sat(min(u+1.f,a)-max(u*1.f,x))*sat(min(v+1.f,b)-max(v*1.f,y))*opacity);
}
void line(F x,F y,F a,F b,C c,F w=1){
 int steps=max(1,(int)ceilf(hypotf(a-x,b-y)));
 for(int i=0;i<=steps;i++){F q=F(i)/steps,u=(a-x)*q+x,v=(b-y)*q+y;box(u,v,u+w,v+w,c);}
}
void glow(F x,F y,C c,F r){
 for(int v=max(0,(int)(y-r*3));v<min(H,(int)(y+r*3+1));v++)
 for(int u=max(0,(int)(x-r*3));u<min(W,(int)(x+r*3+1));u++){
  F k=(sq(u-x)+sq(v-y))/(r*r);
  im[v][u]=im[v][u]+c*(1/sq(1+k));
 }
}
void init(){
 ifstream f("scene.txt");int n;f>>n;town.resize(n);for(auto &b:town)f>>b.a>>b.b>>b.base>>b.top>>b.d>>b.floors;
 for(auto &v:coast)f>>v;
 for(int i=0;i<576;i++)f>>sx[i]>>sy[i]>>minute[i];
 for(int i=0;i<N*N;i++)g[i]=rn(i+9843)*2-1;
 for(int j=0;j<Y;j++)for(int i=0;i<W;i++){
  F x=i*.002f,y=j*.024f;
  fog[j][i]=.6*noise(x,y)+.32*noise(2.3*x,2.6*y)+.15*noise(6*x,6*y)+.08*noise(15*x,17*y)+.05*noise(30*x,40*y);
 }
 for(int i=0;i<W;i++)for(int k=0;k<4;k++){
  F h=0,amp=55-k*9;for(int q=1;q<=512;q*=2){h+=amp*noise((i+k*700)*q*.0024,7*k+75);amp*=.54;}
  ridge[k][i]=Y-(4-k)*(19+19*sq(1.-i/1440.f)) - h*(1-.5*sm(820,1150,i));
 }
}
void sky(){
 C top=mix({5,10,28},{25,55,96},day),mid=mix({14,26,49},{93,110,151},day),edge=mix({37,44,72},{255,150,112},day);
 top=mix(top,{73,126,171},sunrise);mid=mix(mid,{215,176,154},sunrise);edge=mix(edge,{255,213,146},sunrise);
 #pragma omp parallel for
 for(int y=0;y<Y;y++)for(int x=0;x<W;x++){
  F h=F(y)/Y;
  F v=expf(-sq((x-sunX)/470.f));
  F d=hypotf(x-sunX,y-sunY);
  C c=mix(mix(top,mid,sm(-.33,.87,h)),edge,sm(.24,1.04,h));
  c=mix(c,edge,v*day*.35);
  c=c+apricot*(day*v*.17f*sm(.2,.94,h))+lamp*(sunrise*(.40/(1+sq(d/103))+.18/(1+sq(d/31))));
  F cloud=fog[y][x];
  c=c+C{25,15,17}*(cloud*day*sm(.2,.75,h))+C{68,40,24}*(sm(.24,.74,cloud)*day);
  c=c+C{310,285,180}*sm(16.2,14.9,d);
  for(int k=0;k<4;k++){
    F f=sm(ridge[k][x]-.6,ridge[k][x]+.8,y);
    C m=mix({21,31,53},{10,20,34},k/3.f);
    C light=mix({171,126,129},{50,66,86},k/3.f)+C{64,36,18}*(sunrise+day*v*.62);
    c=mix(c,mix(m,light,day),f);
  }
  if(y>Y-coast[x])c=mix({14,21,36},{57,65,82},day)+C{43,30,20}*(sunrise*v);
  im[y][x]=c;
 }
 for(int i=0;i<245;i++){
   F x=rn(i+90)*W,y=rn(i+789)*290;
   glow(x,y,C{136,161,184}*((1-day)*sq(rn(i+822))*.72),.72);
 }
}
void city(){
 int j=0;
 for(auto b:town){
  ++j; F seed=rn(j*37),w=b.b-b.a,h=b.base-b.top;
  F v=expf(-sq((sunX-b.a)/510.f));
  F depth=sm(1030,2050,b.d);
  F value=.68+.4*seed;
  C body=mix({10,17,29},{28,49,64},day)*value+C{11,14,23}*depth+C{54,30,23}*(sunrise*v);
  C side=body+C{44,34,26}*(.09+day*.36+sunrise*v*.74);
  box(b.a,b.top,b.b,Y,body);
  box(b.b-w*(.09+.27*seed),b.top,b.b,b.base+1,side);
  if(w>10){box(b.a+w*.2,b.top-2-seed*3,b.a+w*.54,b.top,body);
    line(b.a+3,b.top-4,b.a+3,b.top,body);}
  if(seed>.83 && h>32){
    line(b.a+w*.58,b.top-11,b.a+w*.58,b.top,body,.8);
    glow(b.a+w*.58,b.top-11,{132,23,9},1.3);
  }
  int cols=max(1,(int)(w/4.3f));
  F dw=w/cols, dh=max(2.f,h/max(1,b.floors));
  for(int r=0;r<b.floors;r++)for(int i=0;i<cols;i++){
    unsigned n=(i+r*311+j*5879)*1237;
    F x=b.a+(i+.22)*dw,y=b.top+(r+.35)*dh;
    if(y>=Y-1)continue;
    F s=rn(n+1499);
    F f=rn(n+8);
    F on=s<.11 ? 1-sm(.22+f*.46,.24+f*.46,t) :
         s<.16 ? sm(.15+f*.5,.182+f*.5,t) : s<.23 ? sm(.45+f*.38,.49+f*.38,t):0;
    F brightness=(.34+rn(n+56)*.8)*(1-sunrise*.65);
    C pane=body*(.78+.35*rn(n+5));
    if(s>.3 && s<.37)pane=pane+lamp*(sunrise*rn(n+12)*v*.55);
    C c=mix(pane,rn(n+71)>.19?lamp:C{150,208,248},on*brightness);
    box(x,y,x+dw*.38,y+min(2.25f,dh*.38f),c);
    if(on>.1)glow(x+.9,y+.7,c*(on*.27),3.);
  }
 }
 // The promenade has its own clock. A few lamps stay on into daylight.
 C wall=mix({9,14,25},{32,41,53},day);
 for(int x=0;x<W;x++){
  int h=2+5*rn(x/44+37)+2*noise(x/8.f,116);
  box(x,Y-h,x+1,Y,wall);
 }
 for(int i=0;i<63;i++){
  if((i>=6 && i<=10)||(i>=30&&i<=36)||(i>=43&&i<=45)||i==57)continue;
  F x=i*23+rn(363+i)*13,y=Y-6-4*rn(i+87);
  line(x,y,x,Y,wall);
  F e=i%11==0 ? .94 : 1-sm(.54+.19*rn(i/7+16),.59+.19*rn(i/7+16),t);
  e*=.48+.64*rn(i+394);
  C c=(i%8==0 ? C{145,218,255}:i>22&&i<30?C{237,177,107}:apricot)*e;
  glow(x,y,c*.25,8);glow(x,y,c*1.6,1.9);glow(x,y,c,1.1);
  glow(x,y+5,c*.32,3);
 }
 for(int i=0;i<6;i++){
  F x=W*fmodf(.11+.181*i+(i%2==0?1:-1)*.012*seconds+1,1),y=Y-7+1.3*noise(x/68,10);
  C c=(i%2==0?C{255,218,167}:C{222,51,18})*(1-.55*sunrise);
  glow(x,y,c*1.3,1.4);glow(x+3,y,c*.9,1.5);glow(x,y,c*.22,7);
 }
}
void river(){
 #pragma omp parallel for schedule(static)
 for(int j=0;j<H-Y;j++){
  F u=F(j)/(H-Y), k=u+.075, freq=1/(.2+k);
  F wide=.65+1.55*u;
  for(int x=0;x<W;x++){
   F a=x*.058/ wide, b=logf(k)*92;
   F ripple=noise(a+seconds*.27,b+seconds*1.25)+.35*noise(a*2.4-seconds*.4,b*2.5-seconds*1.7);
   F swell=noise(a*.43+seconds*.19,b*.28-seconds*.74);
   F slope=ripple+.79*swell;
   F dx=(2+32*u)*noise(a*1.4,b*.75+seconds);
   F offset=(j*.91)+(8+201*u)*slope + .13*j*noise(x*.002,b*.13+seconds*.2);
   F y=Y-1-min(F(Y-1),fabsf(offset));
   auto sample=[&](int n){return im[int(y)][clamp(n,0,W-1)];};
   int q=x+dx;
   C refl=(sample(q-1)+sample(q)*2+sample(q+1))*.25;
   C c=mix(refl*C{.68,.74,.84},mix({1,11,21},{17,50,69},day),.18+u*.56);
   F warmth=expf(-sq((x-sunX)/345.f));
   c=c+C{14,10,14}*(.66+slope*.32)*day+C{92,46,20}*(warmth*sunrise*(.5+slope*.25));
   F sunlight=sm(Y-41,Y-87,sunY);
   F glint=expf(-sq((x-sunX+dx*1.8)/(26+u*114)));
   F flash=sm(.62,1.13,(.58*ripple+.97*swell)+.20*noise(a*3,b*2-seconds));
   c=c+C{255,182,66}*(sunlight*glint*(.32+flash*3.8));
   c=c+C{250,174,92}*(sm(0.,.86,day)*warmth*flash*.24);
   // Shore lamps scintillate in long discontinuous strokes.
   int s=clamp(int(x+dx*.65+ripple*4),0,W-1);
   C lamps=im[Y-8][s]+im[Y-10][s]+im[Y-7][s];
   F energy=sat((lamps.r+lamps.g-310)/350);
   c=c+lamps*(energy*sm(.43,1.12,slope)*.52*expf(-u*4.4));
   // Time in the water runs behind the shore until the ferry passes.
   F wake=shipX-x, hullY=77+wave;
   F spread=abs(j-hullY);
   F front=shipX-.87*spread + (swell*54+ripple*16)*(1.+u);
   F open=1-sm(front-45-105*u,front+46+95*u,x);
   C m=midnight[int(y)][clamp(int(x+dx),0,W-1)];
   C echo=m*C{.65,.76,.98}*(.96-.48*u)+C{2,7,12}*(.62+u*.43);
   C ls=midnight[Y-8][s]+midnight[Y-9][s]+midnight[Y-7][s];
   F heat=sat((ls.r+ls.g-260)/340);
   echo=echo+ls*(heat*sm(.20,1.18,slope)*.63*expf(-u*2.7));
   echo=echo+C{8,12,24}*(day*(.48+.27*slope));
   F boundary=expf(-sq((x-front)/(22+45*u)));
   c=mix(echo,c,open)+C{255,207,137}*(boundary*(.045+.89*sm(.28,1.2,ripple+.47*swell)));

   if(wake>0&&wake<490){
     F dist=abs(j-hullY)-wake*.039;
     c=c+mix({30,36,42},{157,146,113},day)*(expf(-sq(dist/(2+wake*.011)))*(.73+.37*ripple)*(1-sm(0,490,wake)));
   }
   if(j>hullY){
     F span=(j-hullY);
     c=c+apricot*(expf(-sq((x-shipX-7+dx)/(16+span*.055))-span/64)*sm(.18,.94,slope)*.77);
   }
   im[j+Y][x]=c;
  }
 }
}
void ferry(){
 F x=shipX,y=Y+77+wave;
 C dark=mix({6,11,24},{20,35,46},day), trim=mix({28,39,50},{60,76,80},day);
 for(int i=0;i<8;i++)box(x-47+i*.53,y-8+i,x+49-i*1.4,y-7+i,dark);
 box(x-44,y-10,x+42,y-8,trim);box(x-33,y-21,x+31,y-10,dark);
 box(x-35,y-23,x+33,y-21,trim);
 box(x-42,y-22,x+35,y-21,dark);
 box(x+12,y-29,x+27,y-23,dark);
 line(x+11,y-30,x+29,y-30,trim);
 for(int i=-4;i<5;i++){
  C c=lamp*(.62+.26*rn(i+7))*(1-sunrise*.4);
  box(x+i*6-3,y-19,x+i*6+1,y-13,c);glow(x+i*6,y-15,c*.16,4.5);
 }
 box(x+17,y-28,x+24,y-25,{211,185,112});
 for(int i=0;i<3;i++)line(x-40+i*4,y-17,x-40+i*4,y-10,dark);
 line(x-41,y-17,x-32,y-17,dark);
 line(x-12,y-33,x-12,y-22,dark);
 line(x-19,y-30,x-5,y-30,dark);
 line(x-12,y-36,x-12,y-32,dark);
 line(x+36,y-9,x+36,y-17,dark,2);
 box(x+35,y-20,x+38,y-17,dark);
 glow(x-12,y-36,{219,81,38},1.5);glow(x+37,y-11,lamp*1.1,1.7);
 glow(x+4,y-17,apricot*.18,20);
}
int main(int argc,char**argv){
 init();
 int stride=argc>1?atoi(argv[1]):1;
 for(int frame=0;frame<576;frame+=stride){
  t=frame/575.f;seconds=frame/24.f;
  int skyFrame=min(575,int(1.27f*frame));
  sunX=sx[skyFrame];sunY=sy[skyFrame];
  day=sm(.04,.56,t);sunrise=sm(.4,.89,t);
  shipX=-150+max(0.f,t-.345f)*3000;wave=.76*sinf(t*51)+.47*sinf(t*27);
  sky();city();
  if(frame==0)copy(&im[0][0],&im[0][0]+W*Y,&midnight[0][0]);
  river();ferry();
  #pragma omp parallel for
  for(int y=0;y<H;y++)for(int x=0;x<W;x++){
    C c=im[y][x];
    F vignette=1-.18*(sq((x-720)/815.f)+sq((y-350)/525.f));
    F grain=rn(y*W+x+frame*834113)*5.7-2.85;
    auto store=[&](F a){return (unsigned char)clamp(a*vignette+grain,0.f,255.f);};
    out[y][x][0]=store(c.r);out[y][x][1]=store(c.g);out[y][x][2]=store(c.b);
  }
  fwrite(out,1,sizeof out,stdout);
 }
}
