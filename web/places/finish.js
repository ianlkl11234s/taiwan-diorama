import { roughness } from './materials.js';
import { Color } from 'three';

// Apply once to the local instance, never to shared viewer materials.
export function finish(group, { style, monochrome, night = false } = {}) {
  const tone = new Color(style?.building.color ?? (night ? 0xd5dfec : 0xeae5d7));
  const seen = new Set();
  group.traverse((m) => {
    if (!m.isMesh || m.userData.keepColor) return;
    for (const mat of [m.material].flat()) {
      if (!mat.color || seen.has(mat) || mat.userData.keepColor) continue;
      seen.add(mat);
      if (monochrome != null) {
        const c = mat.color;
        const value = 0.24 * c.r + 0.62 * c.g + 0.14 * c.b;
        c.set(monochrome).multiplyScalar(0.44 + 0.56 * Math.sqrt(value));
        mat.emissive?.set(0);
        continue;
      }
      // Keep the luminance hierarchy and navigation lights, mute saturated paints.
      if (mat.emissive?.getHex() || (mat.transparent && mat.opacity < 1)) continue;
      const original = mat.color.getHex();
      const c = mat.color,
        lum = 0.24 * c.r + 0.62 * c.g + 0.14 * c.b;
      c.lerp(tone.clone().multiplyScalar(lum), 0.22).lerp(tone, 0.026);
      if (mat.roughness != null) mat.roughness = roughness(original, style?.building.rough);
    }
  });
}
