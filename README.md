# 某處 · SOMEWHERE

**線上網站**：https://somewhere.itsmigu.com/  
**GitHub Pages 備用站**：https://ianlkl11234s.github.io/taiwan-diorama/

把臺灣的某處，放進玻璃箱裡。在地圖上任選位置與形狀（方形、圓形、多邊形、貝茲曲線），在瀏覽器內即時結合真實地形、全臺建物、樹冠、道路、水體與軌道，生成可旋轉檢視、切換日夜雨景、並能一鍵匯出海報 PNG／3D 列印 STL／GLB 的微縮立體地景模型。

---

## 主要功能

- **全臺＋六大離島瀏覽器即時生成**：涵蓋臺灣本島、澎湖、金門、馬祖、小琉球、綠島、蘭嶼（預烤圖磚託管於 Cloudflare R2 `https://data.itsmigu.com/diorama/`）。
- **四種裁切輪廓＋貝茲曲線節點編輯器**：方形、圓形、多邊形與三次貝茲曲線（點拖拉把手、手繪圈畫轉節點、平滑／尖角切換）；另附全臺 1,477 格建物精細度熱圖、經緯度定位與 4 種地圖底圖切換。
- **12 套實體模型風格**：純白建築、紙質透光、夕陽暖光、翡翠切塊、日落壓克力、霧玻璃箱、樹脂沙層、煙雨微境、微縮街景、白卡紙藝、深底白模、素模攝影（預設垂直 `1.0×`，全風格統一連續時間、玻璃外殼、浮動與慢轉）。
- **寫實日夜、景深與四段天氣**：14 座臺灣地標建築＋5 座橋梁模型、零色差 Linear HDR 移軸景深與光學 Bloom、三層 3D 立體積雲、`晴朗｜多雲｜細雨｜驟雨` 四段雨景（極細反鋸齒雨絲、地形微濺水花、濕潤路面反光與極細水面漣漪）。
- **5 種表現法與動態疊層**：原色、單色、「我家」紅塊與同步波紋擴散、9 大類 POI 分色與細針懸停提示、高度天際線；可疊加全臺 38 條真實軌道光帶與 GPU 主幹道車流光軌。入夜自動開啟車流，手動切換後沿用該選擇。樹形、建築配色、店面、燈光及車流皆為示意，完整材質效果可用 PNG 海報保存。
- **一鍵匯出**：2400×1740 展覽海報 PNG、150 mm 水密實心 3D 列印 STL（支援所有切型）、通用 3D 場景檔 GLB。
- **雙頁三段式收合側欄**：選點頁與模型檢視頁皆採統一的無襯線霧面實底側欄與 `收｜簡｜全` 三段展開控制。
- **桌機限定門口**：手機或無 WebGL2 環境顯示靜態引導頁（可選「仍要嘗試」）。

---

## 模型攝影棚

在模型側欄直接選擇 35、50、85 mm 焦段，或按「原始」回到預設視角。切換焦段會補償拍攝距離，開關攝影棚會保留焦段。展開「模型攝影棚」選木框後可切換柔光、側光或原場景日照。玻璃與浮動在棚拍時暫停。木框、底座與棚燈只用在畫面及 PNG。

- [白卡紙藝 × 白橡木](http://localhost:4385/web/viewer.html?pack=xiangshan-xinyi&style=card&time=0.34&glass=0&studio=oak&light=soft&lens=50)
- [純白建築 × 胡桃木](http://localhost:4385/web/viewer.html?pack=xiangshan-xinyi&style=white&time=0.34&glass=0&studio=walnut&light=side&lens=85)
- [素模攝影 × 黑木](http://localhost:4385/web/viewer.html?pack=xiangshan-xinyi&style=atelier&time=0.34&glass=0&studio=black&light=soft&lens=35)

## 三座地標近景

本機開發頁可直接查看 [台北 101](http://localhost:4385/scripts/experiments/xinyi.html?site=core&baseline&view=landmark)、[高雄 85 大樓](http://localhost:4385/scripts/experiments/xinyi.html?site=kaohsiung&view=landmark)、[臺中國家歌劇院](http://localhost:4385/scripts/experiments/xinyi.html?site=taichung&view=landmark) 並下載素模攝影海報。三座地標為依基地定位的程序化近似，以上連結使用既有圖磚，不讀取市府分段白模。一般模型頁可用 `view=landmark` 進入近景。

## 台北 101 微縮街景試作

包含台北 101 的模型可切換「全景」和「台北 101」。在「原色」表現法下，純白建築、深底白模、素模攝影與微縮街景另提供「街屋」「屋頂」「騎樓」近景，依可用位置顯示。進入近景會關閉浮動。

- [素模攝影](http://localhost:4385/web/viewer.html?pack=xiangshan-xinyi&style=atelier&view=tower&time=0.32&glass=0) 以相機旋轉中心為焦平面，搭配低角度暖光、冷色補光與接觸陰影。取消「景深」可查看全清晰畫面。
- [深底白模](http://localhost:4385/web/viewer.html?pack=xiangshan-xinyi&style=ink&view=tower&time=0.32&glass=0) 用深色地形、淺色量體與低角度日照呈現街廓，可搭配景深。
- [純白建築](http://localhost:4385/web/viewer.html?pack=xiangshan-xinyi&style=white&view=block&time=0.35&glass=0) 保留屋頂、陽台與騎樓柱列，以霧面白材質表現建築結構。
- [微縮街景](http://localhost:4385/web/viewer.html?pack=xiangshan-xinyi&style=city&view=shop&time=0.35&glass=0) 另加入飲料店、水果店、小吃店、停放機車及夜間燈光。
- `web/xinyi.js` 依建物輪廓與道路選點，沿用原有水塔、加蓋，另在符合條件的空屋頂補充細節。附加零件皆為示意，僅顯示在互動畫面與 PNG 海報，不代表實際商家、車位或逐棟調查結果。
- 屋頂、陽台與店面幾何見 `web/parts.js` 和 `web/stores.js`。在專案根目錄執行 `blender --background --factory-startup --python scripts/build_shop.py` 或 `blender --background --factory-startup --python scripts/build_scooter.py` 可重建小吃店或機車。腳本會清空啟動場景並覆寫對應的 GLB。

## 本機開發與部署

### 網頁開發（Vite）
```bash
npm install
npm run dev      # 預設連線上 R2，開 http://localhost:4385/web/
npm run build    # 建置靜態產物至 dist/
```
若本機已有 `work/p1/out*/` 預烤圖磚，可用本機圖磚開發：
```bash
VITE_DIORAMA_DATA=/local-data/ npm run dev
```

### 部署
- **正式站（Cloudflare Workers 靜態資產）**：設定見 `wrangler.jsonc` 與 `_headers`，執行 `npm run build` 後透過 `wrangler deploy` 部署至 `https://somewhere.itsmigu.com/`。
- **備用站（GitHub Pages）**：`push main` 由 `.github/workflows/pages.yml` 自動建置部署。

### 內部後端建包（選用）
若要在無 R2 情況下直接從本機原始圖資建包，需備妥 GDAL／OGR 與來源資料（以環境變數 `DIORAMA_GIS_ROOT` 指定根目錄，見 `scripts/01_build_pack.py` 的 `DEFAULTS`）：
```bash
python3 scripts/serve.py --port 4384
```

---

## 資料來源與授權

程式碼（`web/`、`scripts/`）採 **MIT 授權**（見 `LICENSE`）；MIT **不適用於**下列第三方地理資料與其衍生圖磚／資料包。詳細口徑見 `data/SOURCE.md`。

| 資料 | 來源 | 授權 |
|---|---|---|
| 地形高程 | 內政部 20 m 數值地形模型（2024）＋ GEBCO 2025 海底地形 | 政府資料開放授權條款第 1 版 ／ GEBCO 使用條款 |
| 臺中建物 | 臺中市政府 臺中市建物圖（114 年版，1/1000） | 政府資料開放授權條款第 1 版（可商用，須署名） |
| 全臺與離島建物輪廓 | Overture Maps Buildings `2026-11-18`（© OpenStreetMap ＋ Shi et al. 2023） | ODbL ／ CC BY 4.0 |
| 樓層校準與聚落補棟 | 臺北市建築執照套繪圖（`151936`）＋ 15 縣市門牌位置坐標開放資料 | 政府資料開放授權條款第 1 版 |
| 建物高度回填／補底 | GlobalBuildingAtlas（TUM, Zhu et al. 2025） | **CC BY-NC 4.0（僅限非商業使用）** |
| 樹冠高 | Meta × WRI Global Canopy Height Map v2 | CC BY 4.0 |
| 道路／水體／軌道／POI | © OpenStreetMap contributors ＋ 政府開放資料 | ODbL ／ 政府資料開放授權條款第 1 版 |
| 地圖底圖 | OpenFreeMap、OpenStreetMap、內政部國土測繪中心（NLSC）、Esri | 依各底圖條款署名 |

> 因建物高度回填與部分補底仍含 GlobalBuildingAtlas（CC BY-NC 4.0），本專案衍生圖磚、資料包與線上服務整體**僅供非商業使用**。水塔、頂樓加蓋、部分路幅、高架高度與河湖深度為推估或示意，詳見 `notes/DECISIONS.md`。

---

## 專案結構

| 路徑 | 說明 |
|---|---|
| `index.html`、`web/` | 網站前端（`index.html`／`app.js` 選點與切形、`viewer.html`／`main.js` 3D 引擎、`styles.js` 8 風格、`weather.js` 3D 雲與雨景、`landmarks-geo.js` 地標庫、`rail.js`、`traffic.js`、`exporter.js`、`gen/` 瀏覽器 Worker 建包） |
| `wrangler.jsonc`、`_headers` | Cloudflare Workers 靜態部署（`somewhere.itsmigu.com`）與快取／安全標頭 |
| `data/packs/` | 內附 4 處示範資料包（象山・信義、淡水河口、九份、日月潭）與 `data/SOURCE.md` |
| `scripts/p1/` | 全臺預烤圖磚管線（`run.py`、`fetch_addresses.py`、`build_buildings_v3.py`、`build_buildings_v4.py`、`patch_v4_islands.py`、`build_quality_map.py`、`build_poi.py`、`build_rail.py`） |
| `scripts/experiments/` | 資料補強先導實驗腳本（如 `exp_addr_enrich.py` 三城門牌／建照誤差驗證） |
| `scripts/verify/` | 各階段 Playwright 真實 GPU 視覺與功能自動驗收腳本 |
| `scripts/p2/`、`scripts/p3/` | 瀏覽器建包精度比對、三瀏覽器相容性與地名熱度腳本 |
| `docs/` | 交接與技術文件：`HANDOFF.md`（現況入口）、`EXPERIMENTS.md`（實驗總結）、`PLAN-launch.md`、`PERF.md`、`P1`–`P3` 驗證報告 |
| `notes/DECISIONS.md` | 第一至第十七輪完整設計決策與實測紀錄 |
