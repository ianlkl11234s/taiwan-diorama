#include <cstdio>
#include <cmath>
#include <algorithm>
using namespace std;
constexpr int W=1440,H=810;
unsigned char film[49][H][W*3],rgb[H][W*3];
float minutes[49];
float smooth(float a,float b,float x){
 float z=clamp((x-a)/(b-a),0.f,1.f);return z*z*(3-2*z);
}
int main(){
 FILE *src=fopen("night.txt","r");
 if(!src)return 1;
 for(float& m:minutes)if(fscanf(src,"%f",&m)!=1)return 1;
 if(fread(film,1,sizeof film,stdin)!=sizeof film)return 1;
 for(int f=0;f<432;++f){
  float t=f/24.f,head=48*clamp((t-.85f)/10.5f,0.f,1.f);
  for(int i=0;i<25;i++)for(int plane=0;plane<2;plane++){
   float now=min(head,2.f*i),lag=plane?120*smooth(12.25,16.2,t):0;
   float m=minutes[int(now)]+(now-int(now))*(minutes[min(48,int(now)+1)]-minutes[int(now)])-lag;
   int k=0;while(k<47&&minutes[k+1]<m)k++;
   float z=clamp((m-minutes[k])/(minutes[k+1]-minutes[k]),0.f,1.f);
   z+=(round(z)-z)*smooth(15.85,16.5,t);
   int lo=3*round(W*i/25.f),hi=3*round(W*(i+1)/25.f);
   for(int y=plane?414:0;y<(plane?H:414);y++){
    auto a=film[k][y],b=film[k+1][y];
    for(int x=lo;x<hi;x++)rgb[y][x]=a[x]+z*(b[x]-a[x])+.5f;
   }
  }
  fwrite(rgb,1,sizeof rgb,stdout);
 }
}
