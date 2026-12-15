// S2 composite cell means, south to north. Sample once per scene, outside the render loop.
export function landscapeTint(data, lon, lat) {
  const {origin,step,cols,rows}=data.grid;
  const x=(lon-origin[0])/step-.5, y=(lat-origin[1])/step-.5;
  if (!(x>=-.5 && y>=-.5 && x<cols-.5 && y<rows-.5)) return null;
  const px=atob(data.px), rgb=[0,0,0];
  let support=0;
  for(let r=Math.floor(y);r<=Math.floor(y)+1;r++) for(let c=Math.floor(x);c<=Math.floor(x)+1;c++){
    if(r<0 || c<0 || r>=rows || c>=cols)continue;
    const i=4*(r*cols+c);
    const w=(1-Math.abs(x-c))*(1-Math.abs(y-r))*px.charCodeAt(i+3)/255;
    support+=w;
    for(let k=0;k<3;k++)rgb[k]+=w*px.charCodeAt(i+k);
  }
  if(support<1e-6)return null;
  // Attenuate missing neighbours. Keep luminance shifts smaller than chroma changes.
  const delta=rgb.map((v,k)=>v/support-[115,135,120][k]);
  const mean=(delta[0]+delta[1]+delta[2])/3;
  return delta.map(v=>1+support*Math.max(-.10,Math.min(.10,(v-mean)*.006+mean*.0015)));
}
