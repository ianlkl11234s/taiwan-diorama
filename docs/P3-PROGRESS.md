# P3：清小洞、重建內附四包、網站化（進度）

> 第九輪。依序做三段，分段 commit；中斷後看本表從第一個不是 ✅ 的項目接著做。

| # | 內容 | 狀態 |
|---|---|---|
| 1 | 建物小洞清除（Python＋JS 同規則，`web/build-rules.json`）＋台中車站前後對照＋五地點比對重跑 | ✅ 規則與門檻見 notes/DECISIONS.md 第九輪 |
| 2 | 用新規則重建 `data/packs/` 四包＋縮圖 | ✅ 縮圖沿用（小洞與水塔位置在縮圖尺寸看不出差別） |
| 3a | Vite 打包（npm 依賴、相對路徑、子路徑）＋GitHub Actions 部署 Pages | ✅ `vite.config.js`、`.github/workflows/pages.yml` |
| 3b | 修已知問題：分享連結邊長、收藏縮圖空白、同名地名排序 | ✅ 排序規則見 `scripts/p3/placename_fame.py` |
| 3c | 瀏覽器相容（Chrome、Edge、Firefox、Safari） | 待做 |
| 3d | 錯誤處理（WebGL、Worker、R2 404）、署名與資料來源 | 待做 |
| 3e | vite preview 子路徑驗收＋截圖 r9_* | 待做 |

## 開發與建置

- `npm install` 之後：
  - `npm run dev`：Vite 開發伺服器 http://localhost:4385/web/ 。要用本機後端（Python 建包）時另外開 `python3 scripts/serve.py`（4384），`/api` 與 `/web/backend.json` 會轉過去；沒開就自動走瀏覽器生成。
  - `npm run build`：產物在 `dist/`（不進 git），全部相對路徑。
  - `npx vite preview --base /taiwan-diorama/`：http://localhost:4386/taiwan-diorama/ ，模擬 GitHub Pages 子路徑。
- 部署：`.github/workflows/pages.yml`（push main 時建置並用 actions/deploy-pages 發布）。Pages 來源要在 repo 設定切到「GitHub Actions」。
- 比對腳本 `scripts/p2/verify.py` 改連 Vite 開發伺服器（4385）。
- 同名地名排序：`python3 scripts/p3/placename_fame.py` 從 OSM 算出 `web/placename-fame.json`（同名 ≥ 2 列、分數 > 0 的 919 列，28 KB），網頁搜尋同級結果依分數排。
