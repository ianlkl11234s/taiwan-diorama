// North-up 10 m grid. A disagreement is a review candidate, not a replacement polygon.
export function largestGaps(mask, reference, width=160) {
  if(mask.length!==reference.length || !width || mask.length%width)throw Error('Misaligned cover grids');
  const labels=Uint8Array.from(reference,(v,i)=>{
    if(!v || (v===80)===(mask[i]===80))return 0;
    return v===80?1:2;
  });
  const result={miss:null,extra:null};
  const queue=new Int32Array(labels.length);
  for(let seed=0;seed<labels.length;seed++){
    const kind=labels[seed];
    if(!kind)continue;
    const key=kind===1?'miss':'extra';
    let head=0,count=1,left=width,right=0,top=labels.length,bottom=0;
    queue[0]=seed;
    labels[seed]=0;
    const visit=i=>{
      if(labels[i]===kind){labels[i]=0;queue[count++]=i}
    };
    while(head<count){
      const i=queue[head++],x=i%width,y=Math.floor(i/width);
      left=Math.min(left,x);right=Math.max(right,x);
      top=Math.min(top,y);bottom=Math.max(bottom,y);
      if(x)visit(i-1);
      if(x+1<width)visit(i+1);
      visit(i-width);
      visit(i+width);
    }
    if(count>(result[key]?.cells||0))result[key]={cells:count,box:[left,top,right+1,bottom+1]};
  }
  return result;
}
