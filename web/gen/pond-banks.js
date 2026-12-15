// 以兩個最近的不同池面決定共用池埂。距離單位為 1/3 像素，直走 3、斜走 4。
// Worker 只烘一次，距離和池號不傳入 GPU。黑色不透明為障礙，透明為可補空地。
export function pondBanks(labels, farm, size, k, tones, evidence=null) {
  const n = size * size;
  const near = new Uint32Array(n), next = new Uint32Array(n);
  const empty = 0x7fffffff, limit = Math.ceil((evidence ? 50 : 42)*k*3);
  // 高 16 位為距離，低 16 位為池號。0 是禁區。
  for (let i=0; i<n; i++) {
    const j = i*4;
    const id = ((labels[j]+4)>>3) + (((labels[j+1]+4)>>3)<<5) + (((labels[j+2]+4)>>3)<<10);
    if (farm[j+2] || (labels[j+3] && !id)) continue;
    if (labels[j+3]>=128 && tones[id]) near[i] = id;
    else if (!farm[j]) near[i] = empty;
    next[i] = empty;
  }
  function offer(i, seed, cost) {
    if (!seed || (seed>>>16) + cost > limit) return;
    const candidate = seed + cost*65536;
    if (candidate >= next[i]) return;
    if ((candidate & 65535) === (near[i] & 65535)) {
      if (candidate < near[i]) near[i] = candidate;
    } else if (candidate < near[i]) {
      next[i] = near[i];
      near[i] = candidate;
    } else next[i] = candidate;
  }
  function visit(i,j,cost) {
    offer(i,near[j],cost);
    offer(i,next[j],cost);
  }
  for (const dir of [1,-1]) {
    for (let i=dir>0 ? 0 : n-1; i>=0 && i<n; i+=dir) {
      if (!near[i]) continue;
      const x=i%size, prev=i-dir, row=i-dir*size;
      const left=dir>0 ? x>0 : x<size-1, right=dir>0 ? x<size-1 : x>0;
      if (left) visit(i,prev,3);
      if (row<0 || row>=n) continue;
      visit(i,row,3);
      if (left && near[prev] && near[row]) visit(i,row-dir,4);
      if (right && near[i+dir] && near[row]) visit(i,row+dir,4);
    }
  }
  // 相距過遠或只有單側證據時不造水。兩側等距處留出約 3–5 m 的草埂。
  let added = 0;
  // 相向岸線間兩段距離的總和近似固定。外側轉角處總和向外快速增加，收回延伸量。
  const span = i => (near[i]>>>16) + (next[i]>>>16);
  const unit = 1/(3*k), bank = Math.max(4.5,2/k);
  for (let i=0; i<n; i++) {
    const seed=near[i];
    if (!seed || seed===empty) continue;
    const a=(seed>>>16)*unit, b=(next[i]>>>16)*unit;
    // 穩定水面僅在兩側都有池塘時放寬。已建成區、林地及耕地限制外推。
    const kind=evidence?.[i], wet=kind===80;
    const protectedLand=kind===50 || kind===10 || kind===40 || kind===95;
    let reach = Math.min(wet?20:protectedLand?3:15, Math.max(0, ((wet?50:42)-a-b)*1.4));
    if (reach && a>0 && i>size && i<n-size-1 && i%size && i%size!==size-1) {
      const dx = span(i+1)-span(i-1), dy = span(i+size)-span(i-size);
      reach *= Math.min(1,Math.max(0,(132-dx*dx-dy*dy)/96));
    }
    if (a>reach+3.5) continue;
    const edge = Math.min((b-a-bank)*0.5, a===0 ? 2 : reach-a);
    const mix = Math.min(1,Math.max(0,0.5+edge*k*0.7));
    const value = 35 + (tones[seed & 65535]-35)*mix;

    farm[i*4+2] = Math.round(value*Math.min(1,(reach+3.5-a)/2.8));
  }
  // 輕量低通濾波只修整岸線，不改障礙、水圳或農田。沿用次近距離陣列的空間。
  const smooth = new Uint8Array(next.buffer,0,n).fill(0);
  for (let i=size+1; i<n-size-1; i++) {
    if (!near[i] || !farm[i*4+2] || i%size===0 || i%size===size-1) continue;
    const j=i*4+2, row=size*4;
    smooth[i]=(8*farm[j]+2*(farm[j-4]+farm[j+4]+farm[j-row]+farm[j+row])
      +farm[j-row-4]+farm[j-row+4]+farm[j+row-4]+farm[j+row+4])/20;
  }
  for (let i=0; i<n; i++) {
    if (smooth[i]) farm[i*4+2]=smooth[i];
    if (near[i] && near[i] !== empty && (near[i]>>>16) && farm[i*4+2]>=140) added++;
  }
  return Math.round(added/(k*k));
}
