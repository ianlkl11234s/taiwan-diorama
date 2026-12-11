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
  'index.html',                       // 根目錄轉址到 web/
  'web/gate.js',                      // 桌機門口（一般 script，最先執行）
  'web/backend.json',
  'web/landmarks.json',
  'web/build-rules.json',
  'web/placename-fame.json',          // 地名搜尋：同名地點的知名度
  'data/packs',                       // 內附四個地點的資料包與縮圖
  'renders/preview/r4_white_t4_evening.png',   // 桌機門口的作品圖
];

// 開發用：/local-data/<v1|v2>/<檔名> 提供 work/p1/out（v1）、work/p1/out_v2（v2）的本機預烤檔（支援 Range），
// 讓還沒上傳 R2 的版本也能在瀏覽器測。搭配 VITE_DIORAMA_DATA=/local-data/ npm run dev；只掛在開發伺服器。
function localData() {
  const dirs = { v1: 'work/p1/out', v2: 'work/p1/out_v2' };
  return {
    name: 'local-data',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/local-data/', (req, res, next) => {
        const m = req.url.match(/^\/(v\d+)\/([\w.-]+)$/);
        if (!m || !dirs[m[1]]) return next();
        let f = resolve(ROOT, dirs[m[1]], m[2]);
        if (m[1] === 'v2') { try { statSync(f); } catch { f = resolve(ROOT, dirs.v1, m[2]); } }   // v2 只有建物，其他檔退回 v1
        let st; try { st = statSync(f); } catch { res.statusCode = 404; return res.end(); }
        const r = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
        const start = r ? +r[1] : 0, end = r && r[2] ? Math.min(+r[2], st.size - 1) : st.size - 1;
        res.statusCode = r ? 206 : 200;
        res.setHeader('Accept-Ranges', 'bytes');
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
      input: { app: resolve(ROOT, 'web/index.html'), viewer: resolve(ROOT, 'web/viewer.html') },
    },
  },
  worker: { format: 'es' },
  plugins: [copyRuntimeFiles(), localData()],
  server: {
    port: 4385,
    strictPort: true,
    proxy: { '/api': 'http://127.0.0.1:4384', '/web/backend.json': 'http://127.0.0.1:4384' },
  },
  preview: { port: 4386, strictPort: true },
});
