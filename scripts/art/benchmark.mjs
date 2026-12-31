// Warm draws at a fixed manual hour. One pixel read forces GPU completion;
// exclude startup, JPEG compression, sky regeneration and dev-server HMR.
export async function benchmark(f, view) {
  await f.evaluate((view) => {
    const d = __diorama;
    d.setCityFrame(0);
    d.setCamera(...view);
    d.setTime(0.4);
    d.setTraffic(false);
    for (const id of [
      'cityMotion',
      'treeBreeze',
      'autoRot',
      'seaMotion',
      'coastMotion',
      'pondMotion',
      'riceWind',
    ]) {
      const input = document.getElementById(id);
      if (input?.checked) input.click();
    }
  }, view);
  await f.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  const stats = await f.evaluate(() => {
    const d = __diorama,
      { renderer, camera } = d._dbg(),
      gl = renderer.getContext();
    const pixel = new Uint8Array(4);
    const draw = () => {
      d.renderSync();
      gl.readPixels(1, 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    };
    camera.clearViewOffset();
    draw();
    draw();
    const samples = [];
    const before = performance.memory.usedJSHeapSize;
    for (let n = 0; n < 13; n++) {
      const t = performance.now();
      draw();
      samples.push(performance.now() - t);
    }
    const { calls, triangles } = renderer.info.render;
    return {
      samples,
      calls,
      triangles,
      ...renderer.info.memory,
      heapBefore: before,
      heapAfter: performance.memory.usedJSHeapSize,
      contextLost: gl.isContextLost(),
      cam: d.camera(),
      edges: d.edges(),
      ms: [...samples].sort((a, b) => a - b)[6],
    };
  });
  await f.waitForTimeout(1400);
  const a = await f.evaluate(() => __diorama.frames());
  await f.waitForTimeout(1800);
  stats.idle = (await f.evaluate(() => __diorama.frames())) - a;
  const session = await f.page().context().newCDPSession(f.page());
  await session.send('HeapProfiler.collectGarbage');
  stats.postGC = await session.send('Runtime.getHeapUsage');
  stats.documents = await session.send('Memory.getDOMCounters');
  await session.detach();
  return stats;
}
