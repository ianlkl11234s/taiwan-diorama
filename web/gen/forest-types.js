// 樹木林型以獨立 worker 判讀：只傳座標與高度的副本，絕不移轉／分離渲染器仍會使用的 trees buffer。
const EMPTY_STATUS = '林型圖資尚未讀取';
let worker;
let nextId = 1;
const pending = new Map();

function empty(trees, status) {
  return { types: new Uint8Array(Math.floor((trees?.length || 0) / 3)), status };
}

function getWorker() {
  if (worker) return worker;
  if (typeof Worker === 'undefined') return null;
  worker = new Worker(new URL('./forest-types-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    const resolve = pending.get(data.id);
    if (!resolve) return;
    pending.delete(data.id);
    if (!pending.size) { worker.terminate(); worker = null; }
    resolve({ types: new Uint8Array(data.types), status: data.status || EMPTY_STATUS });
  };
  worker.onerror = () => {
    for (const resolve of pending.values()) resolve(empty(null, '林型圖資讀取失敗，未套用分類'));
    pending.clear();
    worker?.terminate();
    worker = null;
  };
  return worker;
}

/**
 * 依本地 x、y 座標判讀林保署公開概覽圖層。0 是無資料，不表示非森林。
 * @param {{ center: {lon:number, lat:number}, half:number, trees:Float32Array }} input
 */
export async function forestTypes({ center, half, trees }) {
  const count = Math.floor((trees?.length || 0) / 3);
  if (!count) return empty(trees, '無樹木可判定林型');
  if (!(trees instanceof Float32Array) || !Number.isFinite(center?.lon) || !Number.isFinite(center?.lat) || !Number.isFinite(half) || half <= 0) {
    return empty(trees, '林型查詢參數無效，未套用分類');
  }
  const w = getWorker();
  if (!w) return empty(trees, '此環境不支援背景林型查詢，未套用分類');
  const id = nextId++;
  return new Promise((resolve) => {
    pending.set(id, resolve);
    // Structured clone 會複製，不 transfer 原 trees.buffer，主程式可立即繼續渲染。
    w.postMessage({ id, center, half, trees });
  });
}
