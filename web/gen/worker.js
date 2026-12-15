// 生成器 Web Worker：收 {id, params} → 回 {type:'progress'}、{type:'done', pack} 或 {type:'error'}（大陣列用 transfer）
import { build, BuildError } from './build.js';
import { NetError } from './sources.js';

// 與生成器一同版本化，免除啟動後再等三個設定檔的往返。
import landmarks from '../landmarks.json';
import coverage from './coverage.json';
import rules from '../build-rules.json';
const ctx = { landmarks, coverage, rules };

self.onmessage = async (e) => {
  const { id, params } = e.data;
  try {
    const pack = await build(params, (stage, frac) => self.postMessage({ id, type: 'progress', stage, frac }), {
      ...ctx, preview: preview => self.postMessage({ id, type: 'progress', stage: '下載圖磚', frac: .2, preview }, [preview.heights.buffer]),
    });
    self.postMessage({ id, type: 'done', pack }, [pack.height, pack.trees]);
  } catch (err) {
    const code = err instanceof BuildError ? err.code : err instanceof NetError ? 'network' : 'internal';
    self.postMessage({ id, type: 'error', code, message: err.message || String(err), stack: code === 'internal' ? String(err.stack || '') : undefined });
  }
};
