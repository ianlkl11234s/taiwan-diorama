// Fixed-camera double exposure. Linear light buffer shared by both cuts.
#include <cmath>
#include <algorithm>
#include <fstream>
#include <vector>
#include <cstdio>
#include <cstring>
using namespace std;
constexpr int W=1280,H=800,B=4,X=W/B,Y=H/B;
struct P{
 float r=0,g=0,b=0;
 P operator*(float k)const{return {r*k,g*k,b*k};}
 P operator+(P p)const{return{r+p.r,g+p.g,b+p.b};}
 P& operator+=(P a){r+=a.r;g+=a.g;b+=a.b;return *this;}
 P operator-(P p)const{return {r-p.r,g-p.g,b-p.b};}
};
struct Step{float x,y,d;};
struct Walk{float t,v,hold,power;int tone;vector<Step>pts;};
vector<Walk> paths;
P lum[H][W],mini[Y][X],halo[Y][X],wide[Y][X],temp[Y][X];
P color[]={{1,.48,.126},{.23,.72,1},{1,.68,.21},{1,.22,.105}};
using Frame=unsigned char[H][W][3];
Frame stark,town,A,C;
float sq(float a){return a*a;}
float ease(float a,float b,float x){x=clamp((x-a)/(b-a),0.f,1.f);return x*x*(3-2*x);}
void put(float x,float y,P c){
 if(x<0||y<0||x>=W-1||y>=H-1)return;
 int u=x,v=y;float a=x-u,b=y-v;
 lum[v][u]+=c*((1-a)*(1-b));lum[v+1][u]+=c*((1-a)*b);
 lum[v][u+1]+=c*(a*(1-b));lum[v+1][u+1]+=c*(a*b);
}
void ember(float x,float y,float r,P c){
 for(int j=max(0,int(y-r*2));j<min(H,int(y+r*2+1));j++)for(int i=max(0,int(x-r*2));i<min(W,int(x+r*2+1));i++){
 float d=(sq(x-i)+sq(y-j))/sq(r);
 lum[j][i]+=c*(1/sq(1+d));
 }
}
void expose(float now){
 memset(lum,0,sizeof lum);
 int n=0;
 for(auto&w:paths){
   n++;
   float a=(now>=1440?now-1440:now)-w.t;
   // Leave a faint residue from the previous urban cycle, with no cut at midnight.
   if(a<0)a+=1440;
   const auto& p=w.pts;
   float duration=p.back().d/w.v,late=a-duration,rest=late-w.hold;
   if(rest>550)continue;
   // A minority of other routines overlap each hour's dominant palette.
   int tint = w.tone;
   if (n % 6 == 0) tint = (n % 5 == 0 ? 1 : 0);
   else if (n % 11 == 0) tint = 3;
   P hue=color[tint]*w.power;
   float lifetime=27+.42*w.hold;
   if(late<lifetime*6){
    float end=a*w.v;
    for(int i=1;i<int(p.size());++i){
     Step b=p[i-1],c=p[i];if(b.d>end)break;
     float k=min(1.f,(end-b.d)/(c.d-b.d));
     float length=hypotf(b.x-c.x,b.y-c.y)*k;
     int count=max(1,(int)ceilf(length));
     float age=a-(b.d+.5*k*(c.d-b.d))/w.v;
     float trail=.137f*expf(-age/lifetime)+.28f*expf(-age/4.5f)+.78f*expf(-age/.82f);
     if(trail>.001){
      P e=hue*(trail*length/count);
      for(int j=0;j<count;++j){
       float t=k*(j+.5f)/count;float x=b.x+(c.x-b.x)*t,y=b.y+(c.y-b.y)*t;
       put(x,y,e);
      }
     }
     if(k==1){
       unsigned id=n*3181u+i*71u;id=(id^(id>>12))*2246822519u;
       if(id%5==2){float dx=((int)(id>>16)%31-15)*.36f,dy=((int)(id>>12)%31-15)*.36f;
         float intensity=.65f*expf(-age/47)*(1+.19f*sinf(.22f*age+i));
         ember(c.x+dx,c.y+dy,1.12f,hue*intensity);}
     }
     if(k<1){
      float x=b.x+(c.x-b.x)*k,y=b.y+(c.y-b.y)*k;
      ember(x,y,1.85,(hue+P{.63,.51,.34})*2.8f);ember(x,y,4.4,hue*.4f);
     }
    }
   }
   if(late>=0){
    float life=28+1.28*w.hold;
    float k=expf(-max(0.f,rest)/life)*ease(life*5,life*3.5,rest);
    float x=p.back().x,y=p.back().y;
    if(k>.0001){
     float t=ease(0,6,late),angle=n*2.39996f,rr=t*(2+(n%17)*.65);
     x+=rr*cosf(angle);y+=rr*sinf(angle);
     float pulse=1+.12f*cosf(late*.44+n);
     ember(x,y,1.45,hue*(k*pulse*(1.05+1.65*expf(-late))));
     ember(x,y,3.6f+t*1.6f,hue*(.15f*k));
     if(rest>0&&rest<11){
      float r=2+rest*1.31f;
      for(int j=0;j<36;j++)put(x+r*cosf(j*.17453),y+r*sinf(j*.17453),hue*(.26f*ease(11,0,rest)));
     }
    }
   }
 }
}
void blur(P a[][X],P b[][X],int r){
 float k=1.f/(2*r+1);
 for(int y=0;y<Y;y++){
  P v;for(int i=0;i<r;i++)v+=a[y][i];
  for(int x=0;x<X;x++){
   if(x+r<X)v+=a[y][x+r];
   if(x>r)v=v-a[y][x-r-1];
   temp[y][x]=v*k;
  }
 }
 for(int x=0;x<X;x++){
  P v;for(int i=0;i<r;i++)v+=temp[i][x];
  for(int y=0;y<Y;y++){
   if(y+r<Y)v+=temp[y+r][x];
   if(y>r)v=v-temp[y-r-1][x];
   b[y][x]=v*k;
  }
 }
}
float curve[10001];
float light(float a){return curve[clamp((int)(a*800),0,10000)];}
P sample(P a[][X],int x,int y){
 int i=x/4,j=y/4,h=min(i+1,X-1),v=min(j+1,Y-1);
 float u=(x%4)*.25f,t=(y%4)*.25f;
 return (a[j][i]*(1-u)+a[j][h]*u)*(1-t)+(a[v][i]*(1-u)+a[v][h]*u)*t;
}
void compose(float t,float s){
 expose(t);
 memset(mini,0,sizeof mini);
 for(int j=0;j<H;j++)for(int i=0;i<W;i++)mini[j/4][i/4]+=lum[j][i]*(1.f/16);
 blur(mini,halo,1);blur(halo,halo,1);blur(halo,wide,4);blur(wide,wide,4);
 for(int y=0;y<H;y++)for(int x=0;x<W;x++){
   float v=1-.22f*(sq((x-640)/640.f)+sq((y-400)/400.f));
   P e=lum[y][x]*1.48+sample(halo,x,y)*1.1+sample(wide,x,y)*.65;
   float h[3]={light(e.r),light(e.g),light(e.b)};
   const float black[3]={4,8,17},dye[3]={.94,.98,1.085};
   for(int k=0;k<3;k++){
    float l=h[k]*(.76+.24*v),a=A[y][x][k],b=C[y][x][k];
    float base=(a+(b-a)*s)*(.49f*v)*dye[k];
    stark[y][x][k]=min(255.f,black[k]+l*(255-black[k]));
    town[y][x][k]=min(255.f,black[k]*.64f+base+l*(253-base*.91f));
   }
 }
}
int main(int argc,char**argv){
 ifstream f("walks.txt");int n=0;f>>n;if(!n)return 2;
 paths.resize(n);for(auto &w:paths){
  int num;f>>w.t>>w.v>>w.hold>>w.tone>>w.power>>num;w.pts.resize(num);for(auto &a:w.pts)f>>a.x>>a.y>>a.d;
 }
 if(!f)return 3;
 for(int i=0;i<=10000;i++)curve[i]=1-expf(-i/800.f);
 ifstream in("clock.txt");vector<int>m;
 for(int x;in>>x;)m.push_back(x);
 if(m.size()<2)return 4;
 auto load=[](int n,Frame& im){string s="base/"+to_string(n)+".rgb";auto h=fopen(s.c_str(),"rb");if(!h||fread(im,1,sizeof im,h)!=sizeof im)exit(5);fclose(h);};
 int step=argc>1?atoi(argv[1]):1,k=0;
 load(m[0],A);load(m[1],C);
 FILE* fa=step==1?fopen("city.pipe","wb"):nullptr;
 FILE* fb=step==1?fopen("light.pipe","wb"):nullptr;
 for(int t=240;t<=1680;t+=step){
  while(k+2<int(m.size())&&m[k+1]<t){k++;memcpy(A,C,sizeof A);load(m[k+1],C);}
  float u=clamp((t-m[k])/float(m[k+1]-m[k]),0.f,1.f);
  compose(t,u);
  if(step>1){
   for(int j=0;j<2;j++){
    string s=string(j?"light":"city")+to_string(t)+".ppm";FILE*h=fopen(s.c_str(),"wb");fprintf(h,"P6\n%d %d\n255\n",W,H);
    fwrite(j?stark:town,1,sizeof town,h);fclose(h);
   }
  }else{
   fwrite(town,1,sizeof town,fa);fwrite(stark,1,sizeof stark,fb);
  }
  if(t%60==0)fprintf(stderr,"%d\n",t);
 }
 if(fa)fclose(fa);
 if(fb)fclose(fb);
}
