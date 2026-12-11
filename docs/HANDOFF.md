# 接手入口（2026-12-12 暫停時的狀態）

新 session 先讀這份，再按需讀 `docs/PLAN-launch.md`（上線計畫）、`notes/DECISIONS.md`（設計決定）、各階段 `docs/P*-PROGRESS.md`。

## 東西在哪

| 項目 | 位置 |
|---|---|
| 專案（本 repo） | `GIS/taiwan-diorama`，公開 repo https://github.com/ianlkl11234s/taiwan-diorama（main，MIT） |
| 測試站 | https://ianlkl11234s.github.io/taiwan-diorama/ （push main → GitHub Actions `pages.yml` 自動建置部署） |
| 網頁原始碼 | `web/`（`app.js` 選點頁、`main.js` 模型、`geometry.js`、`styles.js`、Worker 建包）；`npm run dev`／`npm run build` |
| 建包規則（Python 與瀏覽器共用） | `web/build-rules.json`、`web/landmarks.json` |
| 預烤資料（線上） | R2 `https://data.itsmigu.com/diorama/`：v1＝`buildings_z14`、`osm_z14`、`canopy_z14`.pmtiles＋`placenames.json`；v2＝`buildings_z14.pmtiles`（臺中官方建物）。網頁各檔讀哪一版在設定裡（見 ae967b4／902c835） |
| 預烤資料（本機成品） | `work/p1/out/`（v1）、`work/p1/out_v2/`（v2），gitignored |
| 預烤流程 | `python3 scripts/p1/run.py`（可中斷續跑，進度 `work/p1/PROGRESS.json`、`docs/P1-PROGRESS.md`） |
| 上傳 R2 | 站主本機上傳工具的 `diorama-put` 子指令（預設 dry-run；可指定版本；同名不覆寫，上傳後逐檔核對）。**寫 R2 前要站主同意** |
| 臺中官方建物原檔 | `GIS/taipei-gis-analytics/data/raw/base_map/taichung_buildings_114/`（含 SOURCE.md，gitignored）；處理檔 `work/p1/official/tc114.gpkg`（337 MB） |
| 原始資料（Python 建包用） | DEM、GBA 建物、OSM、樹冠在 `GIS/` 其他 repo，路徑見 `README.md`「獨立 clone 時」（可用 `DIORAMA_GIS_ROOT` 指定） |
| 建物資料研究筆記 | analytics 分支 `docs/official-buildings-diorama`（worktree `taipei-gis-analytics/.worktrees/docs-official-buildings/`）：`docs/topic-research/official_buildings_for_diorama.md`、`open_buildings_sources_for_diorama.md`，已 push（未開 PR） |
| 給站主看的截圖 | `~/Desktop/Pulse圖片/2026-12-11_象山微縮模型/`（各輪子資料夾）、`~/Desktop/Pulse圖片/2026-12-11_微縮地景開放建物來源/`；repo 內 `renders/preview/`（新圖不進 git） |

## 現況

- P0 效能、P1 全臺預烤、P2 瀏覽器生成、P3 網站化都完成；第十輪臺中改官方建物（v2）已上 R2 並部署。
- 整站仍是非商用：臺中以外的建物輪廓與高度都來自 GlobalBuildingAtlas（CC BY-NC 4.0）。

## 待站主決定（2026-12-12 已問、未回）

1. 中區老街屋放大 3 倍後像細長的塔：先維持（推薦）／臺中降垂直誇大／限制高寬比。
2. 一座廟對到多棟官方建物（177 座）：照現在（推薦）／OSM 廟不被官方取代。
3. 臺中以外改用 Overture（OSM＋中山大學 Shi 團隊 AI 建物）要不要用 Shi 的 AI 建物：用（推薦，留來源欄）／只用 OSM。
4. 要不要另開「規則推估高度」實驗（用臺中官方樓層訓練、驗證）：要（推薦）——不做就一直不能商用。
5. 改 Overture 後南部建物變稀（屏東總面積 −38%）：接受並用航照抽查（推薦）／保留 GBA。
6. 上線：網域（建議 `diorama.itsmigu.com`）、託管（建議 Cloudflare Pages）、P4 部署同意。
7. analytics 研究筆記分支要不要開 PR 合進 master（已 push）。

## 待辦

- [ ] Edge、Safari.app 手動檢查（清單在 `docs/P3-PROGRESS.md`）。
- [ ] 地名缺「玉山」、頭城「大溪」（內政部地名沒有）→ 從 OSM 補，產生 `placenames.json` 新版上 R2 v2（需同意）。
- [ ] 依上面 3–5 題的答案：建物 v3（Overture＋臺中官方＋推估高度），授權改 ODbL 並更新署名頁；之後才能談商用。
- [ ] 臺中港區幾塊被拿掉的 GBA 大斜塊沒有官方建物對應（可能是料場），有航照時確認。
- [ ] Penghu、金門、馬祖沒有建物與樹冠資料。
- [ ] 本機空間（磁碟很緊）：`work/p3/pw-browsers/`（約 640 MB，自動測三瀏覽器用）、scratchpad 樣本、垃圾桶約 700 MB，不需要時清掉；`work/p1/official/`、analytics 的臺中原檔重建 v2 時要用。

## 慣例

- 只支援桌機；風格只留白色漂浮、霧玻璃箱、樹脂沙層；UI 是方形漂浮玻璃（直角、半透明）。
- 長工作要可中斷續跑（`.done` 標記＋原子改名）。
- push 前掃描本機絕對路徑、公司名、祕密字樣（掃描指令記在站主的私人記憶，不放公開 repo）。
- push、寫 R2、正式部署都要站主同意。
