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

// Separate gross corrections from new errors. A net score can hide a shift
// to different cells. No-data and non-water class changes are not evidence.
export function waterChanges(previous,current,reference) {
  if(previous.length!==current.length || current.length!==reference.length)
    throw Error('Misaligned change grids');
  const counts={recovered:0,removedExtra:0,newMiss:0,newExtra:0,unobserved:0};
  for(let i=0;i<current.length;i++){
    const wet=current[i]===80;
    if(wet===(previous[i]===80))continue;
    if(!reference[i]){counts.unobserved++;continue}
    if(reference[i]===80)counts[wet?'recovered':'newMiss']++;
    else counts[wet?'newExtra':'removedExtra']++;
  }
  return counts;
}

// Count the threshold against raw intersections, never rounded site scores.
export function waterSummary(scores) {
  let hit=0,union=0,sites=0,passed=0,sum=0;
  for(const score of scores){
    if(!score)continue;
    const area=score.hit+score.extra+score.miss;
    if(!area)continue;
    hit+=score.hit;
    union+=area;
    sites++;
    sum+=score.hit/area;
    if(score.hit*4>=area*3)passed++;
  }
  return {sites,passed,pooled:union?hit/union:null,mean:sites?sum/sites:null};
}
