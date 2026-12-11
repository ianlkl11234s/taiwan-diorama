// 生成器 Web Worker：收 {id, params} → 回 {type:'progress'}、{type:'done', pack} 或 {type:'error'}（大陣列用 transfer）
import { build, BuildError } from './build.js';
import { NetError } from './sources.js';

let ctx = null;
async function loadCtx() {
  if (ctx) return ctx;
  const [landmarks, coverage, rules] = await Promise.all([
    fetch(new URL('../landmarks.json', import.meta.url)).then((r) => r.json()),
    fetch(new URL('./coverage.json', import.meta.url)).then((r) => r.json()),
    fetch(new URL('../build-rules.json', import.meta.url)).then((r) => r.json()),
  ]);
  return (ctx = { landmarks, coverage, rules });
}

self.onmessage = async (e) => {
  const { id, params } = e.data;
  try {
    const c = await loadCtx();
    const pack = await build(params, (stage, frac) => self.postMessage({ id, type: 'progress', stage, frac }), c);
    self.postMessage({ id, type: 'done', pack }, [pack.height, pack.trees]);
  } catch (err) {
    const code = err instanceof BuildError ? err.code : err instanceof NetError ? 'network' : 'internal';
    self.postMessage({ id, type: 'error', code, message: err.message || String(err), stack: code === 'internal' ? String(err.stack || '') : undefined });
  }
};
