# 某處｜機場與城市場景交接

2026-12-20。從 `dev` 接續。這次以 `origin/main` 的 97bae6b 為基底，253e952 帶入已發布的 110 個地點與 B 版介面，fb14ba2 修正機場低角度深度精度、機坪銜接、松山機輪接地和飛機陰影。航跡研究檔、舊分支歷史和本機產物不進公開倉庫。

## 本次驗收

Cloudflare 正式版 d3b32e1d-3663-419f-adaa-4c6fccceefbf，上一版 4158901c-dda2-4024-8ce8-01104d43db73。正式站 Chrome 17 座各 16 個鏡位，含縮放、環繞及四方向低角度。685,385 個道面取樣未測得深度穿透，已排除實際山坡遮蔽。16 座有飛機，48 個模型各有陰影，逐站另用移除陰影的畫面確認投影可見。恆春靜態。線上讀回 193 項通過，HTML 比入口、其他比 SHA-256。這些是固定鏡位抽查，未覆蓋每幀、所有裝置或每個輪胎的地面交點。證據見本機 work/city-places/index.html、live17/、assets.log、contact.log、turn.log。

## 發版方式

1. 新工作從 dev 分支開始，先整合回 dev。建置前確認 Git 狀態與正式站的版本，保留其他工作樹。
2. 用 Node 22.12+ 執行 `npm ci`、`npm run build`。執行 `node scripts/verify/places-map.mjs`、`places-turn.mjs`、`places-contact.mjs`，後兩支同目錄。確認 110 景、連續起降與滑行，以及機輪和陰影。
3. 啟動 `npm run preview -- --host localhost --port 4628 --strictPort`。另備 Playwright 與 Chrome，執行 `node scripts/verify/places-orbit.mjs http://localhost:4628`，可在網址後加 ICAO 篩選，松山鍵為 airport。輸出在 work/city-places/orbit。另有 places-depth.mjs 與 places-viewer.mjs 檢查松山與返回地圖流程。
4. 之後選定測試通過的提交，透過 dev → main PR 發版。合併 main 觸發 GitHub Pages，Cloudflare 需另部署同一版本，再核對資產及正式網址。這次先從 dev 發布到 Cloudflare，未改 main。
5. 本次保留原站 scenes-v7 的 110 個舊版 .bin 下載網址。檔案僅留在原發布樹 public/scenes-v7，發版時複製到 dist/scenes-v7，主地圖不讀它們。機場、校舍輪廓採 © OpenStreetMap contributors，ODbL，下載版在 public/scenes-v7 內。其他資料限制見 README 和 data/SOURCE.md。

## Backlog

- 優先補 Safari、手機 GPU、低耗電與雨夜畫面，驗證不同視角、鏡頭運動及長時間循環。補測翼尖、登機橋、牽引車和機坪碰撞。
- 嘉義、花蓮、澎湖、望安、綠島、蘭嶼的部分連接道依模型推估，補實際道面資料。恆春待有可靠營運資料再評估班機。
- 釐清舊版下載檔的長期保存與自動建置。補齊其餘 94 所校園的具名校舍與校界。航跡權利和時間覆蓋確認前只保留程序化動畫。
- 延續原順序，先做 P8 街區與 P10 在地建築，再做 P9 其他港口、P12 離島聚落、P11 分時航線、P13 天氣。電影跨 48 秒接縫、特製模型 3D 匯出另列待辦。
