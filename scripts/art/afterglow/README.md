# 人走了以後，光還在

獨立的離線影片產生器。資料仍用「某處」的地景包和太陽時計。三支無聲影片包含有建築、光跡和同步對照。這是藝術詮釋，人流由程式生成，沒有使用個人軌跡。

## 重現台南片

專案版本以 2780dc3 為起點。環境需有專案套件、Playwright、Chromium、Node 22 以上、Python 3 搭配 NumPy、SciPy、Pillow，以及支援 C++17 的 g++、FFmpeg、libass、Noto CJK。擷取使用現有的 scripts/art/cloud.mjs 與圖磚服務。建置後啟動供擷取使用的檢視器。

```sh
npm run build -- --outDir work/after/site
python3 -m http.server 4375 --bind 127.0.0.1 --directory work/after/site
```

另一個終端機從專案根目錄執行以下步驟。攝影機位置與太陽仰角於每個取樣點核對。每次選不同地方或攝影機請用不同的 OUT 資料夾。

```sh
export OUT=work/after
node scripts/art/afterglow/capture.mjs
python3 scripts/art/afterglow/routes.py "$OUT"
bash scripts/art/afterglow/encode.sh
python3 scripts/art/afterglow/package.py
```

在 work/after/public 取得 city.mp4、light.mp4、pair.mp4 及含離線播放器、影片和劇照的 Tainan.zip。最後一步為這次台南作品專用。展間首頁與舊作另由 collection.sh 從先前雲端成果整理，原始影格、離線舊作和 GIS 副本皆不進版控。

## 換一個地點

```sh
export LON=121.5645 LAT=25.0335 SIZE=1.4 PLACE=臺北信義區 DATE=2026-10-01 OUT=work/after-xinyi
node scripts/art/afterglow/capture.mjs
python3 scripts/art/afterglow/routes.py "$OUT"
bash scripts/art/afterglow/encode.sh
```

SIZE 用公里。CAMERA 可指定 JSON 陣列，依序為方位角、仰角、檢視距離與目標三維座標。預設鏡位適合平坦街區，山區需按地勢調整。地點名稱只用於對照版片頭。畫面為 1280 × 800，對照版為 1920 × 784。圖層透過攝影機矩陣和取樣地形投影，保留完整的圖形軌跡，因此高樓或樹冠不會遮去後方光點。

## 規則與限制

- 從可走的道路折線每隔約七公尺補節點，連接距離在 2.5 公尺內的端點和鄰近路段，排除快速道路與標記為橋梁的路段。依連通範圍求最短路徑，不跨越分離的路網。此模型可能合併彼此靠近的巷道，亦可能漏掉可通行的橋，不適用導航。
- 住宅、生活機能、商業、學校、廟宇等目的地優先取自建物用途或 POI。市場與商場採通用關鍵字。缺少類別時從路網節點抽取。使用 12 組時段分布再混合零星行程，固定種子 9441。橘金、青藍、紅橙表達作息交疊，不等於即時人數。
- 各段步速抽樣自每分鐘 44 至 92 公尺。經過後的殘光按時間呈指數衰減，停留點的衰減時間為 28 分鐘加上停留時間的 1.28 倍。保留跨午夜的殘光，從 04:00 到翌日 04:00 每分鐘一格。軌跡取同一個光緩衝區，兩版的建築背景不同。日照以當地日期及座標生成 111 個 WebGL 取樣，在晨昏加密，背景於相鄰幀間混合。
- 這次擷取台南中西區 900 公尺見方，包含 2,788 棟建物、415 段道路和 132 個地點。取景聚焦在湯德章紀念公園及永福國小一帶。共 6,976 趟合成行程，其中部分位於鏡頭外。完整路網為創作用途。對照版時鐘以五分鐘為單位顯示。
- 其他四個地區僅做路網生成測試。它們的靜態包未帶 POI 分類，涵蓋缺少用途時的替代規則。沒有全台逐地驗收。無連通道路或可達行程時會回報原因。
- 內政部 DTM、GEBCO、OSM、Overture Maps、GlobalBuildingAtlas 等圖資沿用專案 [資料授權](../../../data/SOURCE.md)。僅供非商業研究。

## 驗證

```sh
python3 scripts/art/afterglow/check.py
bash scripts/art/afterglow/collection.sh
node scripts/art/afterglow/serve.mjs
```

另一個終端執行 `node scripts/art/afterglow/verify.mjs`。放映頁只服務 work/after/public 裡的展覽成品，監聽雲端機器的 127.0.0.1，支援影片範圍讀取。適合私人檢視，未提供公開部署授權。
