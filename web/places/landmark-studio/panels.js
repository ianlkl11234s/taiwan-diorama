// Buffer adjacent static faces by finish before handing them to the normal place
// baker. A 12-segment arch otherwise constructs 60 tiny THREE.Mesh instances.
// Flush before any solid to preserve triangle and material order exactly.
import { BufferGeometry, Float32BufferAttribute } from 'three';

export function drawPanels(s, build) {
  const batches = new Map();
  function flush() {
    for (const [color,vertices] of batches) {
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new Float32BufferAttribute(vertices,3));
      geometry.computeVertexNormals();
      s.mesh(geometry,color);
    }
    batches.clear();
  }
  function face(color,...points) {
    if (!batches.has(color)) batches.set(color,[]);
    const vertices = batches.get(color);
    for (let i=2;i<points.length;i++) vertices.push(...points[0],...points[i-1],...points[i]);
  }
  const solid = fn => (...args) => {
    if (batches.size) flush();
    return fn(...args);
  };
  build({face, box:solid(s.box), cyl:solid(s.cyl), mesh:solid(s.mesh), rod:solid(s.rod)});
  flush();
}
