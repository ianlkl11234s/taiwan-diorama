# 上線計畫：使用者自己生成的臺灣微縮地景

> 2026-12-11 起草。目標：公開網站，使用者在地圖上框一塊臺灣（0.8–3 km 見方），在**自己的瀏覽器**裡生成模型；伺服器只放靜態檔，不做計算。**只支援桌機**，手機顯示「請用電腦開啟」。

## 1. 架構：離線預烤全臺 → 瀏覽器只組裝

現在的做法是本機 Python（GDAL）裁切來源資料、合併建物、烘道路，每塊 17–22 秒，而且一次只能做一塊，不能開放給很多人用。改法是把**貴的、與地點無關的處理一次做完全臺**，存成靜態圖磚放在 Cloudflare R2；瀏覽器只抓框內的圖磚、組幾何。

| 資料 | 現況 | 上線要做的 |
|---|---|---|
| 高程（含海底） | ✅ 已有：`tiles.itsmigu.com/bathy/{z}/{x}/{y}.png`（terrarium RGB，z10–13，內政部 20 m DTM＋GEBCO，CORS 開放）。z13 在臺灣約 17 m／像素，與 20 m DTM 相當 | 直接用 |
| 建物＋高度 | ⚠️ 有，但不能直接用：`data.itsmigu.com/site/urban/buildings_value_taiwan.pmtiles`（z16、有 h）。同一棟被圖磚切成多片，現在靠 Python 合併 | 新做「微縮地景專用建物圖磚」：全臺先合併、不切邊（`--no-clipping`＋feature id，瀏覽器去重），附廟宇標記與 `building:part` |
| 道路、地面分區、水體、高架、廟宇 | ⚠️ 現有 `osm_road_drive.pmtiles` 只有車道 | 新做一份 OSM 圖磚：道路全等級（含人行道、階梯，帶 bridge／tunnel／layer／width／lanes／name）、公園綠地、鋪面、水體、建物分段 |
| 樹冠高 | ❌ 只有本機 GeoTIFF | 轉成灰階 PNG 圖磚（z14，只含陸地），瀏覽器取樣撒樹 |
| 地名搜尋 | 本機內政部地名 CSV | 轉成小型 JSON 索引放 R2；不使用 Nominatim（其使用政策不允許大量查詢） |

瀏覽器端：把 `01_build_pack.py` 的步驟改寫成 JavaScript，放在 Web Worker 執行（不卡畫面），包括裁切與上採樣 DEM、道路烘成貼圖（OffscreenCanvas）、建物擠出與貼地、水位推估、水塔與頂樓加蓋（固定亂數種子，同一地點每次相同）、高架。101 竹節這類專屬造型改成「地標表」（OSM id → 特製造型），之後可逐步加入其他地標。

熱門地點（象山、九份、淡水、日月潭…）預先生成好放 R2，點了直接載入。分享連結用網址帶 `經緯度＋邊長＋風格`。

## 2. 上線前檢查清單

| 項目 | 結論 | 處理 |
|---|---|---|
| MapLibre GL JS | ✅ BSD-3 開源函式庫，免費，不是付費服務 | 照用 |
| 底圖 OpenFreeMap | ⚠️ 免費、免金鑰、可商用，須署名；但沒有服務保證，靠捐款營運 | 上線先用；備案：Protomaps 臺灣範圍底圖 PMTiles 放自己的 R2（幾百 MB，完全自管）。程式裡底圖網址做成一個設定，換備案只改一處 |
| three.js／MapLibre 走 jsDelivr CDN | ✅ 2026-12-11 已改成 Vite 打包（npm 依賴），不再連 CDN | `vite.config.js`；部署 `.github/workflows/pages.yml` |
| 建物資料授權（GlobalBuildingAtlas，CC BY-NC 4.0） | ⚠️ 只能非商業使用 | 網站不放廣告、不收費；頁面署名 |
| 臺中建物改用臺中市建物圖（建物 v2，政府資料開放授權條款第 1 版，可商用） | ⚠️ 臺中以外與臺中少數保留的建物仍是 GBA，整站仍非商業 | 上線前先把 `v2/buildings_z14.pmtiles` 傳上 R2，再部署（網站已改讀 v2，沒傳會 404） |
| OSM（ODbL） | ✅ 須署名「© OpenStreetMap contributors」；公開的衍生圖磚屬 share-alike，照 ODbL 提供即可 | 頁面與 README 署名 |
| 內政部 DTM、Meta 樹冠高（CC BY 4.0）、GEBCO | ✅ 署名即可 | 頁面署名 |
| 費用 | ✅ 新增圖磚約 0.5–0.8 GB，R2 儲存每月約 0.01 美元；下載流量（egress）免費；讀取每百萬次 0.36 美元（每塊模型約 50 次讀取，1 萬塊／月 ≈ 0.2 美元）；靜態網站託管免費 | — |
| 很多人同時用 | ✅ 計算在使用者電腦，伺服器不會塞車 | 不需要排隊或限流 |
| 手機 | 不支援 | 偵測手機（觸控＋螢幕寬）或 WebGL2 不可用 → 顯示「請用電腦開啟」＋作品圖 |
| 瀏覽器 | 需 WebGL2 | ✅ Chrome、Firefox、WebKit 自動跑過（`scripts/p3/browsers.mjs`）；Edge 與 Safari.app 照 `docs/P3-PROGRESS.md` 手動清單 |
| 推估與示意 | 水塔、頂樓加蓋、部分路幅、高架高度、河湖深度是推估 | 模型頁「資料來源與推估」照實列出（瀏覽器生成依實際地形來源寫 DTM＋GEBCO 或只有 GEBCO） |
| R2 跨網域讀取 | ✅ 2026-12-11 實測：`data.itsmigu.com/diorama/` 回 `Access-Control-Allow-Origin: *`、允許 Range、預檢 204 | GitHub Pages 網域可直接讀 |
| 隱私 | 不登入、不收集個資 | 之後若要統計，只用匿名計數 |

## 3. 分階段

| 階段 | 內容 | 驗收 |
|---|---|---|
| **P0 效能**（✅ 2026-12-11 完成，待站主看過） | 在真實 GPU 量基準（載入時間、轉動 FPS、三角形數、記憶體），依量測結果優化 | 象山在 MacBook 上轉動穩定 60 fps 或接近；優化前後數字並列。結果：M3、Retina 解析度下環繞 GPU 每格 11.2 → 5.9 ms、每格三角形 102 萬 → 30 萬、載入與記憶體不變，見 `docs/PERF.md`。另完成：桌機限定門口、沒有後端時的靜態模式（GitHub Pages 測試站） |
| P1 預烤資料（✅ 2026-12-11 已上傳 R2 `data.itsmigu.com/diorama/v1/`） | 建物、OSM、樹冠高圖磚與地名索引，全臺產生 → 上傳 R2（**上傳前站主同意**） | 抽 5 個地點，圖磚內容與本機 Python 版一致。結果：四份共約 234 MB；5 個地點建物逐棟 100% 相同、道路與水體差 < 0.1%、樹點差 < 1%，見 `docs/P1-PROGRESS.md`、`docs/P1-VERIFY.md` |
| P2 瀏覽器生成（✅ 2026-12-11 完成，待站主看過） | 建包流程改寫成 JS＋Web Worker | 同一地點，瀏覽器版與 Python 版模型對照截圖差異可接受；生成時間 ≤ 15 秒（一般桌機）。結果：5 個地點建物、101、廟、高架、水體逐一相同，道路段數差 ≤ 1%、樹點 ≤ 2%，高程陸地平均差 0.3–3.2 m；同角度截圖看不出差別；生成 0.6–1.7 秒（只測 Chrome）。另完成：靜態模式自由選點、地名搜尋、瀏覽器收藏、分享連結、錯誤提示（P3 的部分項目提前做）。見 `docs/P2-PROGRESS.md`、`docs/P2-VERIFY.md` |
| P3 網站化（✅ 2026-12-11 完成，Pages 已改 GitHub Actions 自動部署） | Vite 打包、桌機限定畫面、分享連結、熱門地點、錯誤處理、署名頁 | 四種瀏覽器開過；錯誤畫面實際觸發過。結果：Chrome、Firefox、WebKit 各 8 項全過（子路徑、搜尋、生成、收藏縮圖、分享、R2 404、Worker 失敗），WebGL 不可用用 Chrome 關 3D 觸發過；Edge、Safari.app 待手動。見 `docs/P3-PROGRESS.md` |
| P4 上線 | 部署靜態網站、網域（建議 `diorama.itsmigu.com`） | 正式網址從另一台電腦冷開成功；**部署前站主同意** |

## 4. 待站主決定

- 網域名稱（建議 `diorama.itsmigu.com`）。
- 靜態網站放哪：Cloudflare Pages（與 R2 同一家，建議）或沿用 terrain-art 的 Zeabur。
- P4 部署需一次同意。
- 建物來源與商用與否：見 `docs/HANDOFF.md`「待站主決定」。
