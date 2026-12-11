# 互動微縮地景模型（diorama）

把一塊臺灣的地形＋建物做成玻璃箱裡的小模型：實心方塊、頂面是真實地形與建物、四面是剖面地層，可旋轉、可切三種風格（白色漂浮、霧玻璃箱、樹脂沙層）與時間。第一塊：台北信義區象山＋台北 101（2.4 km 見方）。

## 獨立 clone 時

- **只看內附的四塊模型**（象山・信義、淡水河口、九份、日月潭）：不需要任何來源資料。
  ```bash
  python3 -m http.server 4380 --bind 127.0.0.1
  # 開 http://127.0.0.1:4380/ （自動導到 web/）
  ```
  沒有後端時網站自動進「靜態模式」：選地點頁只列 `data/packs/index.json` 的內附地點，自由選點顯示「即將推出」。GitHub Pages 從 main 分支根目錄發布即可（已有 `.nojekyll`，所有路徑都是相對的，子路徑下可用）。
- **桌機限定**：手機（觸控為主且螢幕窄）或瀏覽器不支援 WebGL2 時，顯示「請用電腦開啟」，不載入地圖與 3D；頁面上的「仍要嘗試」可強制進入。
- **生成新地點**：需要本機的來源資料（內政部 20 m DTM、建物 PMTiles、OSM 臺灣 pbf、Meta 樹冠高、GEBCO、內政部地名），以及 gdal／ogr CLI。用環境變數 `DIORAMA_GIS_ROOT` 指向放這些資料的根目錄（目錄結構見 `scripts/01_build_pack.py` 的 `DEFAULTS`），再跑 `python3 scripts/serve.py --port 4383`。資料包 `meta.json` 裡的 `<GIS>/…` 就是相對這個根目錄的路徑。
- 原始資料放在本 repo 的上一層（與 `taipei-gis-analytics/` 同層）時會自動找到，不必設環境變數。下方「啟動」一節的 `projects/2026-12-diorama/` 前綴是舊工作區的寫法，在本 repo 根目錄執行時去掉即可。

## 資料授權

程式碼（`scripts/`、`web/`）採 MIT 授權（見 `LICENSE`）；MIT 不適用於下列資料與由其衍生的資料包、圖片。

資料包（`data/packs/`）由以下資料衍生，使用時請一併署名，詳細口徑見 `data/SOURCE.md`：

| 資料 | 授權 |
|---|---|
| 內政部 20 m 數值地形模型（2024） | 政府資料開放授權條款第 1 版 |
| GlobalBuildingAtlas（TUM, Zhu et al. 2025） | **CC BY-NC 4.0（僅限非商業使用）** |
| 臺中市政府 臺中市建物圖（114 年版，1/1000 地形圖建物層；瀏覽器生成的建物 v2，臺中範圍） | 政府資料開放授權條款第 1 版（可商用，須署名） |
| OpenStreetMap（道路、水體、建物、地面分區） | ODbL，© OpenStreetMap contributors |
| Meta × WRI Global Canopy Height Map v2 | CC BY 4.0 |
| GEBCO 2025 | GEBCO 使用條款（署名） |

臺中的官方建物可以商用，但臺中以外（以及臺中裡官方沒畫到、保留下來的少數建物）仍是 GBA，所以本專案資料包與成品整體**仍不可商業使用**。水塔、頂樓加蓋、部分路幅、高架高度、河湖深度是推估或示意，清單見 `notes/DECISIONS.md`。

## 啟動（內部版，只在本機跑）

```bash
# 在 repo 根目錄：一個 port 同時提供網頁與建包 API（只綁 127.0.0.1）
python3 scripts/serve.py --port 4383
# 瀏覽器開 http://127.0.0.1:4383/web/
```

- **選地點**（`web/index.html`）：淡色地圖上拖曳方框、調邊長（0.8–3 km）、搜尋地名（本機內政部地名 CSV）、或點四張預設地點卡；按「生成模型」後端跑 `01_build_pack.py`，畫面顯示各階段與秒數，完成後轉場進模型。生成過的地點留在「收藏」列（縮圖在第一次開模型時自動存）。同參數不重建。
- **看模型**（`web/viewer.html?pack=<name>`，也可單獨開）：左上展品標籤（地名、座標、邊長、海拔；「資料來源與推估」可展開）；下方工具列：風格、時間或日夜、垂直誇大（預設＝資料包建議值）、玻璃／浮動／慢轉；右下可切「底部／側邊」兩種版面、收合工具列；右上「換地點」「回到地圖」。
- 網頁靠 `web/backend.json` 判斷有沒有後端：檔案內容是 `{"api": false}`，`serve.py` 會攔下這個路徑回 `true`。
- 建包或存縮圖後會自動重寫 `data/packs/index.json`（`scripts/pack_index.py`，本機生成的 `p…` 地點不列）。
- 效能量測：`scripts/perf_bench.sh <標籤>`，或在模型頁主控台跑 `await __diorama.perf({ dpr: 2 })`；網址加 `?perf=1` 顯示即時面板。基準與優化紀錄在 `docs/PERF.md`。
- 後端 API：`GET /api/packs`、`POST /api/build {lon,lat,size_m,title}`、`GET /api/job/<id>`、`GET /api/search?q=`、`POST /api/thumb/<name>`。建包一次一個，先寫到 `data/packs/.building-*` 再換名。
- 從網頁生成的新地點名稱是 `p<緯度>n<經度>e<邊長>`，只留本機（已 gitignore）；要進 git 的地點寫進 `recipe.json` 用固定名稱。

Three.js 0.170 與 MapLibre 4.7 從 jsDelivr 載，底圖是 OpenFreeMap Positron（免金鑰），要有網路。

## 檔案

| 位置 | 內容 |
|---|---|
| `recipe.json` | 各區塊（pack）的參數 |
| `scripts/01_build_pack.py` | 中心經緯度＋邊長 → 資料包。`python3 scripts/01_build_pack.py --recipe recipe.json xiangshan-xinyi` |
| `scripts/02_capture.sh` | 用 agent-browser 拍各風格 × 日夜（要先開伺服器；`VIEW=close STYLES=… DNS=day PREFIX=… URL=…` 可改視角與範圍） |
| `scripts/03_contact_sheet.py` | 8 張拼 2×4 對照圖 |
| `scripts/04_before_after.py` | 兩張圖左右並排的前後對照（第二輪道路） |
| `data/packs/<name>/` | 資料包（meta.json、height.f32、buildings.json、trees.f32、water.json、roads.json、landuse.json、features.json＝高架與頂樓水塔） |
| `scripts/serve.py` | 本機後端：靜態檔＋建包排隊／進度／快取＋地名搜尋＋縮圖 |
| `scripts/pack_index.py` | 產生 `data/packs/index.json`（靜態模式的地點清單） |
| `scripts/perf_bench.sh` | 效能量測（有視窗的瀏覽器、真實 GPU），結果寫到 `docs/perf/` |
| `web/` | index.html＋app.js（選地點外層）、viewer.html＋main.js（模型檢視）、ui.css（共用字體與方形玻璃元件）、gate.js（桌機限定門口）、geometry.js（幾何與 AO）、styles.js（風格 preset）、textures.js（程序化貼圖） |
| `renders/preview/` | 第一輪 8 張＋對照圖；第二輪道路前後；第三輪 `r3_*`（白色漂浮時間序列、玻璃開關、特寫、`r3_overview.png` 總覽）；第四輪 `r4_*`；第五輪 `r5_*`（新地點、介面、`r5_overview.png`）；第六輪 `r6_*`（效能前後對照 `r6_overview_perf.png`、介面 `r6_overview_ui.png`） |

換區塊：網頁上選，或在 recipe.json 加一個 pack 跑 01（`--recipe recipe.json <name>`），再開 `viewer.html?pack=<name>`。第五輪 recipe 有四塊：象山・信義、淡水河口、九份、日月潭。
