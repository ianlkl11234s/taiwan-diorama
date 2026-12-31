# 人走了以後，光還在

獨立的離線影片產生器。資料仍用「某處」的地景包和太陽時計。三支無聲影片包含有建築、光跡和同步對照。這是藝術詮釋，人流由程式生成，沒有使用個人軌跡。

## 重現台南片

專案版本以 2780dc3 為起點。環境需有專案套件、Playwright、Chromium、Node 22 以上、Python 3 搭配 NumPy、SciPy、Pillow，以及支援 C++17 的 g++、FFmpeg、libass、Noto CJK。擷取使用現有的 scripts/art/cloud.mjs 與圖磚服務。建置後啟動供擷取使用的檢視器。

```sh
npm run build -- --outDir work/after/site
npm run preview -- --outDir work/after/site --host 127.0.0.1 --port 4375 --strictPort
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

另一個終端執行 `node scripts/art/afterglow/verify.mjs`。放映頁只服務 work/after/public 裡的展覽成品，監聽雲端機器的 127.0.0.1，支援影片範圍讀取。此腳本只供私下檢視。公開版另由專案 art 目錄發布。

## 光的記憶・台南互動版

視覺來自同一組 camera.json、walks.txt 及 sky 影格。從專案根目錄跑完 capture.mjs 與 routes.py 後，使用下列步驟重建互動素材。換地點請先輸出到另一個目錄，沿用 art/echo 的播放程式，並調整展示文字和封面。生成器只使用投影、時刻與步行資料，街道類別由上游決定。

```sh
python3 scripts/art/afterglow/echo.py work/after work/echo-assets
```

- day.webp 是 4 × 6 張、每張 960 × 600 的地面曝光。每張的分鐘索引列於 day.json，清晨和黃昏較密集。24 小時循環的最後一段回到 04:00 首幀。
- paths.bin 只有畫框附近的投影資料。以距離為參數簡化曲線，容許螢幕定位誤差 0.38 像素。台南示範含 116,896 個線段、3,734 個停留點。用 16 bytes 表達一段或一點，座標為 1/16 像素，時刻為 1/40 分鐘，均可由 echo.py 的 record 與 draw.js 的 layout 追溯。
- WebGL 2 的道路發光長度依通過時間、步速和停留時間決定。停留後的殘光比路徑長。三種餘光把時間常數乘以 0.08、1、2.8。長尾仍有上限。為了保持瀏覽器互動流暢，使用加法混合與多層解析度模糊，省略原片的零星微粒和離開時的小光圈。畫面是由同一組路徑即時再繪。
- 切片模式下，畫面左側是中央時間減十二小時，右側是加十二小時。每片使用區間中點。連續模式依橫向位置推移時間。停留點按中心取時，亮暈可溢到相鄰切片。
- 在發行版的 art/echo/ 可用 `?at=1230&view=light` 開啟 20:30 光跡，或 `?cut=24` 開啟全天切片。若 WebGL 2 或材質大小不足，會顯示夜景對照和原放映室連結。

```sh
ECHO_URL=https://ianlkl11234s.github.io/taiwan-diorama/art/echo/ node scripts/verify/verify_echo.mjs
```

## 同一分鐘，換到港邊

[預設台南](https://ianlkl11234s.github.io/taiwan-diorama/art/echo/)與[基隆港邊](https://ianlkl11234s.github.io/taiwan-diorama/art/echo/?place=keelung)共用同一份程式，影片仍以台南為主。只擷取互動版需要的 24 格請加上 --echo。完整影片仍使用預設 111 格。兩個模式請分開輸出。

使用本頁開頭的站台在 4375 埠執行以下命令。基隆範例使用 5dd5e59 的地景，請求寬度 1.05 公里，瀏覽器實際建包寬度為 1,100 公尺。本批產生 5,295 個可用節點、8,728 趟合成行程，7,316 趟至少一段進入取景邊界，簡化後有 146,414 條線段、4,585 個停留點。港邊僅利用原有地景和路網。街道會有缺漏，尤其是連通性受限處。光跡可能沿橋面通過水道，畫面沒有額外補造的步道。

```sh
export OUT=work/echo-keelung
LON=121.7418 LAT=25.1299 SIZE=1.05 node scripts/art/afterglow/capture.mjs --echo
python3 scripts/art/afterglow/routes.py "$OUT"
python3 scripts/art/afterglow/echo.py "$OUT" "$OUT/pub"
```

僅發行 pub 目錄的 day.json、day.webp、paths.bin，另用互動版的畫面生成 evening.jpg。請先核對投影效果與畫面授權。更新素材並重新建置站台後，可用以下命令輸出 20:00 的對照封面到 work/echo。

```sh
ECHO_URL=http://127.0.0.1:4375/art/echo/ node scripts/art/afterglow/poster.mjs keelung
```

點城市名可保留同一分鐘。複製連結會暫停播放，網址只記下城市、從首日零時起算的分鐘（240 至 1680）、畫面分界（千分比）、餘光和切片模式。網址其餘欄位不會轉傳。若剪貼簿無法寫入，就顯示可選取的完整連結。時間不同的切片只取一日循環，隔天的凌晨沿用同一組資料。
