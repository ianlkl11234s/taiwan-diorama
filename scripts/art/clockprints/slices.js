function slices(g,pics,mins,count,delay,expand=-1,blend=0){
 const w=g.canvas.width,h=g.canvas.height,cut=Math.round(h*414/810)
 const pick=i=>Math.round(48*i/(count-1))
 function paint(j,x0,x1,top,bottom){
  if(x1<=x0)return
  const im=pics[j],sx=im.naturalWidth/w,sy=im.naturalHeight/h
  g.drawImage(im,x0*sx,top*sy,(x1-x0)*sx,(bottom-top)*sy,x0,top,x1-x0,bottom-top)
 }
 function earlier(j){
   if(!delay)return j
   let a=mins[j]-delay
   while(j>0&&Math.abs(a-mins[j-1])<Math.abs(a-mins[j]))j--
   return j
 }
 let focus=expand>=0?Math.min(count-1,Math.floor(expand*count)):-1
 let left=0
 for(let i=0;i<count;i++){
  let j=pick(i),right=Math.round(w*((1-blend)*(i+1)/count+(i>=focus?blend:0)))
  if(!delay)paint(j,left,right,0,h)
  else{
   paint(j,left,right,0,cut)
   paint(earlier(j),left,right,cut,h)
  }
  left=right
 }
 return focus<0?[]:[mins[pick(focus)],mins[earlier(pick(focus))]]
}
