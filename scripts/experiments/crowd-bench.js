// 在 viewer.html?scene=nye&crowd=1 就緒後於開發工具執行
// await (await import('/scripts/experiments/crowd-bench.js')).benchmark()
export function benchmark() {
  const { show, shot, layer } = window.__crowd;
  const { THREE, renderer, camera } = window.__diorama._dbg();
  const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
  const { width, height } = renderer.domElement;
  const target = new THREE.WebGLRenderTarget(width,height);
  const pixel = new Uint8Array(4);
  const result = { width, height, renderer:info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL), samples:[] };
  const original = renderer.getRenderTarget();
  const frame = full => {
    if (full) {
      window.__diorama.renderSync();
      gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
    } else {
      renderer.setRenderTarget(target);
      renderer.render(layer.group,camera);
      renderer.readRenderTargetPixels(target,0,0,1,1,pixel);
      renderer.setRenderTarget(original);
    }
  };
  try {
    shot('district');
    frame(true);
    for (const full of [false,true]) {
      for (const mode of full ? ['light'] : ['dots','light','solid']) {
        for (const n of [0,10000,50000,65000,100000,200000]) {
          const actual = show(mode,n);
          frame(full);
          const ms=[];
          for (let i=0;i<(full ? 3 : 7);i++) {
            const start = performance.now();
            layer.tick(i/10);
            frame(full);
            ms.push(+(performance.now()-start).toFixed(2));
          }
          const median = [...ms].sort((a,b)=>a-b)[Math.floor(ms.length/2)];
          result.samples.push({full,mode,actual,median,ms});
          console.log(full?'city':'layer',mode,actual,median);
        }
      }
    }
    return result;
  } finally {
    renderer.setRenderTarget(original);
    target.dispose();
    shot('plaza');
    show('light',65000);
  }
}

// 固定信義街區、預設 6.5 萬人與 4% 暖光。讀回一個像素，包含等待 GPU 的時間。
// await (await import('/scripts/experiments/crowd-bench.js')).measureDistrict()
export async function measureDistrict() {
  const lab=window.__crowd, viewer=window.__diorama;
  const {renderer}=viewer._dbg(), gl=renderer.getContext(), pixel=new Uint8Array(4);
  const playing=document.getElementById('flowToggle').textContent==='暫停';
  lab.play(false);
  lab.shot('district');
  lab.show('ember',65000);
  lab.setRate(4);
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  function frame(t) {
    const start=performance.now();
    lab.layer.tick(t);
    const tick=performance.now()-start;
    viewer.renderSync();
    gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
    return {tick,total:performance.now()-start};
  }
  try {
    frame(0);
    const samples=Array.from({length:5},(_,i)=>frame((i+1)/24));
    const median=key=>samples.map(s=>s[key]).sort((a,b)=>a-b)[2];
    return {size:[gl.drawingBufferWidth,gl.drawingBufferHeight], moving:lab.layer.moving,
      cars:lab.cars, cache:{...lab.cacheStats}, samples, tick:median('tick'), total:median('total')};
  } finally {
    lab.play(playing);
  }
}
