# P3：清小洞、重建內附四包、網站化（進度）

> 第九輪。依序做三段，分段 commit；中斷後看本表從第一個不是 ✅ 的項目接著做。

| # | 內容 | 狀態 |
|---|---|---|
| 1 | 建物小洞清除（Python＋JS 同規則，`web/build-rules.json`）＋台中車站前後對照＋五地點比對重跑 | ✅ 規則與門檻見 notes/DECISIONS.md 第九輪 |
| 2 | 用新規則重建 `data/packs/` 四包＋縮圖 | ✅ 縮圖沿用（小洞與水塔位置在縮圖尺寸看不出差別） |
| 3a | Vite 打包（npm 依賴、相對路徑、子路徑）＋GitHub Actions 部署 Pages | ✅ `vite.config.js`、`.github/workflows/pages.yml` |
| 3b | 修已知問題：分享連結邊長、收藏縮圖空白、同名地名排序 | ✅ 排序規則見 `scripts/p3/placename_fame.py` |
| 3c | 瀏覽器相容（Chrome、Edge、Firefox、Safari） | ✅ Chrome、Firefox、WebKit 自動跑過；Edge 與真的 Safari 要手動（下方清單） |
| 3d | 錯誤處理（WebGL、Worker、R2 404）、署名與資料來源 | ✅ |
| 3e | vite preview 子路徑驗收＋截圖 r9_* | ✅ `renders/preview/r9_overview.png` |

## 開發與建置

- `npm install` 之後：
  - `npm run dev`：Vite 開發伺服器 http://localhost:4385/web/ 。要用本機後端（Python 建包）時另外開 `python3 scripts/serve.py`（4384），`/api` 與 `/web/backend.json` 會轉過去；沒開就自動走瀏覽器生成。
  - `npm run build`：產物在 `dist/`（不進 git），全部相對路徑。
  - `npx vite preview --base /taiwan-diorama/`：http://localhost:4386/taiwan-diorama/ ，模擬 GitHub Pages 子路徑。
- 部署：`.github/workflows/pages.yml`（push main 時建置並用 actions/deploy-pages 發布）。Pages 來源要在 repo 設定切到「GitHub Actions」。
- 比對腳本 `scripts/p2/verify.py` 改連 Vite 開發伺服器（4385）。
- 同名地名排序：`python3 scripts/p3/placename_fame.py` 從 OSM 算出 `web/placename-fame.json`（同名 ≥ 2 列、分數 > 0 的 919 列，28 KB），網頁搜尋同級結果依分數排。

## 瀏覽器相容（2026-12-11）

`scripts/p3/browsers.mjs`（Playwright，有視窗）在 `vite preview --base /taiwan-diorama/` 上跑同一套流程：子路徑首頁轉址、搜尋「九份」、自由選點生成（臺中車站 1.8 km）、收藏縮圖、分享連結（size=1800、style=fog）、R2 404、Worker 載入失敗。

| 瀏覽器 | 版本 | 8 項 | 生成資料包 | 按下生成到看到模型 |
|---|---|---|---|---|
| Chrome（本機安裝） | 158 | 全過 | 1.3 秒 | 3.3 秒 |
| Firefox（Playwright） | 162 | 全過 | 1.7 秒 | 3.6 秒 |
| WebKit（Playwright，Safari 的引擎） | 27.2 | 全過 | 0.9 秒 | 2.8 秒 |

三個瀏覽器生成的建物（1,102 棟）、樹點（745）完全相同，PNG 解碼（樹冠、高程）沒有色彩轉換差異。
WebGL 不可用另用 `scripts/p3/no_webgl.mjs`（Chrome `--disable-3d-apis`）：門口頁提示；強制進入後地圖改文字提示、模型頁建不起來時回地圖並提示。

Playwright 用 `npm install --no-save` 裝在本 repo 的 node_modules（不寫進 package.json），Firefox、WebKit 裝在 `work/p3/pw-browsers/`（約 640 MB，不進 git；不需要時整個資料夾刪掉即可）。

### 只能手動驗的（約 5 分鐘）

這台 Mac 沒有安裝 Edge；Playwright 的 WebKit 不等於 Safari.app（Safari 自動化要在 Safari 設定裡開「允許遠端自動化」）。用 Edge 與 Safari 各開一次測試站：

1. 開 `https://<帳號>.github.io/taiwan-diorama/`：會自動轉到 `/web/`，看到淡色地圖與左側面板。
2. 搜尋「九份」：第一筆是「新北市瑞芳區・聚落」，點它，方框移過去。
3. 按「生成模型」：進度框幾秒內跑完，進到模型；拖曳轉動順、沒有破圖。
4. 打開左上「資料來源與推估」：有地形、建物、樹冠、OSM 四行來源，最後一行寫「在這台瀏覽器生成」。
5. 按右上「分享」：出現「已複製分享連結」；貼到新分頁，直接生成同一塊、邊長一樣。
6. 按「回到地圖」：收藏列多一張有縮圖的卡片；滑過卡片右上出現 ×，按下會刪掉；重新整理後收藏還在。
7. 拉方框邊長到 0.8 與 3.0 各生成一次；把方框拖到海上按生成，底部出現「沒有陸地」的提示。

## 補驗（2026-12-11）

- 縮圖與分享（`scripts/p3/thumb_share.mjs`，三引擎）：霧玻璃風格縮圖第 1 次就拍成；拿掉縮圖後從收藏重開會補拍；「分享」按鈕複製的網址含 `/taiwan-diorama/web/` 與 `style=fog`，剪貼簿被拒時跳出可複製的對話框。總覽裡有一張佔位框是因為檢查腳本在模型開啟後馬上換頁，來不及拍。
- 乾淨 checkout：`git archive HEAD` 解開後建置，dist 檔案清單與本機一致（56 個檔），`npm ci --dry-run` 通過。
- 開發模式：Vite（4385）＋serve.py（4384）在瀏覽器裡開內附包、用 Python 後端生成、縮圖 POST 都通。
- 五地點比對以 npm 版套件重跑，建物逐棟仍 100% 相同。
- R2 跨網域：回 `Access-Control-Allow-Origin: *`，允許 Range。
- 知名度只用在名稱完全相同的那一層，前綴與包含結果照舊（行政區優先）。
- 同名排序抓不到的：頭城「大溪」與主峰「玉山」不在內政部地名資料裡（只有臺南、臺東的大溪，關西、南化的玉山），沒有列可以加分；要補得從 OSM 或其他來源加地名列。
