import * as THREE from 'three';

// 沿用主畫面的 HDR 與景深暫存。靜態底圖保留深度，行人和車燈仍受建築遮擋。
export function createCrowdCache(renderer, camera, scene, people, traffic, spark) {
  const copy = new THREE.ShaderMaterial({
    uniforms: { city: { value:null }, depth: { value:null } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `
      uniform sampler2D city, depth;
      void main() {
        ivec2 pixel = ivec2(gl_FragCoord.xy);
        gl_FragColor = texelFetch(city, pixel, 0);
        gl_FragDepth = texelFetch(depth, pixel, 0).r;
      }`,
    depthFunc: THREE.AlwaysDepth, toneMapped:false,
  });
  const previous = new THREE.Matrix4(), matrix = new THREE.Matrix4();
  let stored = null;
  let bloomReady=false;
  const stats = { builds:0, hits:0, far:false, bloomHits:0 };
  function keepBloom(ambient) {
    const hit=ambient && bloomReady;
    bloomReady=ambient && !hit;
    if(hit) stats.bloomHits++;
    return hit;
  }
  function invalidate() { stored=null; bloomReady=false; }
  renderer.domElement.addEventListener('webglcontextrestored', invalidate);
  function render(city, output, quad, quadScene, quadCam, distance) {
    // 全景時將不發光的靜止人群一次繪入城市材質，行走與光點持續更新。
    const pass=people.children[0].material.uniforms.crowdPass;
    const far=!!pass && distance>2.8;
    if (stats.far!==far) invalidate();
    stats.far=far;
    camera.updateMatrixWorld();
    matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    if (stored!==city || !matrix.equals(previous) || renderer.shadowMap.needsUpdate) {
      const visible=traffic.visible, lit=spark.visible;
      // 全景會把靜態群眾烘入底圖，煙火只屬於動態層。
      spark.visible=false;
      traffic.visible=false;
      people.visible=far;
      if(far) pass.value=-1;
      try {
        renderer.setRenderTarget(city);
        renderer.render(scene,camera);
      } finally {
        if(far) pass.value=0;
        traffic.visible=visible;
        spark.visible=lit;
        people.visible=true;
      }
      previous.copy(matrix);
      stored=city;
      bloomReady=false;
      stats.builds++;
    } else stats.hits++;
    copy.uniforms.city.value=city.texture;
    copy.uniforms.depth.value=city.depthTexture;
    quad.material=copy;
    renderer.setRenderTarget(output);
    renderer.render(quadScene,quadCam);
    const clear=renderer.autoClear;
    renderer.autoClear=false;
    try {
      if(far) pass.value=1;
      renderer.render(people,camera);
      if(traffic.visible) renderer.render(traffic,camera);
    } finally {
      if(far) pass.value=0;
      renderer.autoClear=clear;
    }
  }
  return {render,invalidate,keepBloom,stats};
}
