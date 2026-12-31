// Vite 打包設定：網站入口是 web/index.html（選地點）與 web/viewer.html（模型，放在 iframe 裡）。
// - base './'：產物全部用相對路徑，放在任何子路徑（例如 GitHub Pages 的 /taiwan-diorama/）都能用。
// - 執行時才 fetch 的檔案（內附資料包、地標表、建包規則、桌機門口的作品圖等）照原本的相對位置複製進 dist/。
// - 開發：npm run dev（Vite，port 4385）；要用本機後端建包時另外開 python3 scripts/serve.py（port 4384），
//   /api 與 /web/backend.json 會轉給它。沒開後端時網頁自動走瀏覽器生成。
import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { cpSync, mkdirSync, statSync, createReadStream } from 'node:fs';

const ROOT = import.meta.dirname;
// 執行時以相對網址讀取、不經過打包的檔案（來源 → dist 內的同一個位置）
const COPY = [
  'art',                              // 非商業放映室，使用相對路徑
  '_headers',                         // Cloudflare Workers 靜態資產快取與安全標頭
  'index.html',                       // 根目錄轉址到 web/
  'web/places/landmark-studio/reviewed.js', // 與地標圖鑑共用的預覽清單
  'web/gate.js',                      // 桌機門口（一般 script，最先執行）
  'web/backend.json',
  'web/landmarks.json',
  'web/build-rules.json',
  'web/placename-fame.json', 'web/station-names.json',          // 地名搜尋：同名地點的知名度
  'web/building-quality.json',        // 全臺建物精細度分布（選點頁熱圖＋即時完整度提示）
  'data/packs',                       // 內附四個地點的資料包與縮圖
  'renders/preview/r4_white_t4_evening.png',   // 桌機門口的作品圖
];

// 開發用：/local-data/<v1|v2|v3|v4|v7>/<檔名> 提供本機預烤檔（支援 Range），
// 若本機已產出 out_v4/buildings_z14.pmtiles，/local-data/v2/buildings_z14.pmtiles 自動優先提供最新版（v4→v3→v2）以便免改設定即時驗收。
function localData() {
  const dirs = { v1: 'work/p1/out', v2: 'work/p1/out_v2', v3: 'work/p1/out_v3', v4: 'work/p1/out_v4', v5: 'data', v6: 'data', v7: 'work/p1/out_v7' };
  const firstExisting = (cands) => {
    for (const p of cands) { try { statSync(p); return p; } catch { /* next */ } }
    return cands[cands.length - 1];
  };
  return {
    name: 'local-data',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/local-data/', (req, res, next) => {
        const cleanUrl = (req.url || '').split('?')[0];
        const m = cleanUrl.match(/^\/(v\d+|v2-orig)\/([\w.-]+)$/);
        if (!m) return next();
        const ver = m[1], file = m[2];
        let f;
        if (ver === 'v2-orig') {
          f = resolve(ROOT, dirs.v2, file);
        } else if (!dirs[ver]) {
          return next();
        } else if (ver === 'v2' && file === 'buildings_z14.pmtiles') {
          f = firstExisting([resolve(ROOT, dirs.v4, file), resolve(ROOT, dirs.v3, file), resolve(ROOT, dirs.v2, file)]);
        } else if (ver === 'v4') {
          f = firstExisting([resolve(ROOT, dirs.v4, file), resolve(ROOT, dirs.v3, file), resolve(ROOT, dirs.v2, file), resolve(ROOT, dirs.v1, file)]);
        } else if (ver === 'v3') {
          f = firstExisting([resolve(ROOT, dirs.v3, file), resolve(ROOT, dirs.v2, file), resolve(ROOT, dirs.v1, file)]);
        } else if (ver === 'v2') {
          f = firstExisting([resolve(ROOT, dirs.v2, file), resolve(ROOT, dirs.v1, file)]);
        } else {
          f = resolve(ROOT, dirs[ver], file);
        }
        let st; try { st = statSync(f); } catch { res.statusCode = 404; return res.end(); }
        const r = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
        const start = r ? +r[1] : 0, end = r && r[2] ? Math.min(+r[2], st.size - 1) : st.size - 1;
        res.statusCode = r ? 206 : 200;
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Content-Length', end - start + 1);
        if (r) res.setHeader('Content-Range', `bytes ${start}-${end}/${st.size}`);
        createReadStream(f, { start, end }).pipe(res);
      });
    },
  };
}

function copyRuntimeFiles() {
  let outDir;
  return {
    name: 'copy-runtime-files',
    apply: 'build',
    configResolved(c) { outDir = c.build.outDir; },
    closeBundle() {
      // Keep old direct preview links on the same production picker.
      // The local modelling lab remains available only on the dev server.
      cpSync(resolve(outDir,'web/places/index.html'),resolve(outDir,'web/places/preview.html'));
      for (const f of COPY) {
        const dst = resolve(outDir, f);
        mkdirSync(resolve(dst, '..'), { recursive: true });
        cpSync(resolve(ROOT, f), dst, { recursive: true, filter: (p) => !/\/data\/packs\/(p\d|\.building-)/.test(p) });
      }
    },
  };
}

export default defineConfig({
  root: ROOT,
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      input: { scenes:resolve(ROOT,'web/places/index.html'), app: resolve(ROOT, 'web/index.html'), viewer: resolve(ROOT, 'web/viewer.html'), glass: resolve(ROOT, 'web/glass.html') },
    },
  },
  worker: { format: 'es' },
  plugins: [copyRuntimeFiles(), localData()],
  server: {
    port: 4385,
    strictPort: true,
    proxy: { '/api': 'http://127.0.0.1:4384', '/web/backend.json': 'http://127.0.0.1:4384' },
  },
  preview: { port: 4386, strictPort: true, proxy: {} },
});
