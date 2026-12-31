# 雲過某處

五種生成式天光習作。開啟 [互動展間](https://ianlkl11234s.github.io/taiwan-diorama/art/sky/)，使用時間軸比較。每景為 2026 年 8 月 10 日的臺灣時間，日期用來定位太陽。雲層、風、星點、住戶開燈與投影均為藝術推演。

| 永久錨點 | 景觀 | 時段 | 取景 |
| --- | --- | --- | --- |
| #fire | 金邊 | 17:45–17:55 | 從象山一側向西北望信義 |
| #veil | 初透 | 05:50–06:00 | 日月潭向東北，晨光照在原有水面 |
| #storm | 雨歇 | 17:00–17:10 | 九份山路，破雲後的局部光束 |
| #tide | 渡口 | 18:10–18:20 | 淡水河口的橋影與斜陽 |
| #blue | 晚燈 | 19:05–19:15 | 從西北望向九份聚落，太陽低於地平線 |

## 生成方式

1. plates.mjs 從資料包讀取中心座標，使用正式檢視器載入地形、建築與既有水面。在同一鏡位擷取三個相隔五分鐘的太陽時刻。以真實太陽模式和每秒 24 格的城市時鐘交叉比對。地面透明度來自額外的白色材質通道。這些擷取設定只在離線產生器中生效。
2. cloud.cpp 在三維網格生成雲量，使用多頻噪聲、雲底高度和密度控制形態。沿中央時刻的太陽方向積分透光率，再沿視線積分直射、天光、深度和遮蔽。白天存兩層，夜間使用一層薄雲，以固定的弱環境光代替直射。
3. art/sky/render.js 和 light.glsl 使用 WebGL 2，依相機方位、俯仰、視角將太陽定位，透過分層平流和擾動推演風。雲隙亮帶在畫面空間估計，採近似方向性遮光。地景在三個曝光點間混合，無逐格重算三維體積，無即時氣象、天文星表或精確雲影追蹤。取景範圍外無遠景延伸。沒有修改共用水體。
4. 一景十分鐘，互動播放約 32 秒。影片輸出為 16 秒的無聲加速版。讀取系統的減少動態設定，支援省電畫質。降級模式可瀏覽同鏡位的中間時刻。

## 重現

需 Node 22 以上、專案依賴、Playwright、Chromium、Python 3、NumPy、Pillow、支援 OpenMP 的 C++17 編譯器及 FFmpeg。自專案根目錄執行。兩個預覽程序分別在獨立終端執行。輸出會更新 art/sky 中對應的公開資產。

```sh
npm run build -- --outDir work/skylight/dist
node node_modules/vite/bin/vite.js preview --outDir work/skylight/dist --host 127.0.0.1 --port 4551 --strictPort
python3 -m http.server 4588 --bind 127.0.0.1 --directory art/sky
```

```sh
node scripts/art/skylight/plates.mjs
python3 scripts/art/skylight/bake.py
node scripts/art/skylight/proof.mjs
cp work/skylight/{fire,veil,storm,tide,blue}.jpg art/sky/
node scripts/verify/verify_skylight.mjs
node scripts/art/skylight/film.mjs
```

可在 plates、bake、proof、film 後方接景名，只製作指定場景。VIEWS_ONLY=1 只重建地面與索引，適用於鏡位、時間及雲參數皆未改動。預覽版可用 DRAFT=1 WIDTH=768 只取中央時刻，請勿拿草稿發行。換地點時需提供相同規格的臺灣地景包，在 plates.mjs 設定包名、相對中心的相機東向距離、相對基準面的高度、北向距離（均為公尺）、視線方位、仰角、垂直視野及當日分鐘。自訂鏡位應另驗收視野、地面高度及是否被遮擋。

公開站以 SKY_URL 指定含尾斜線的完整網址，可直接執行 verify_skylight.mjs。另見 [資料來源與授權](../../../data/SOURCE.md)。供非商業觀賞。
