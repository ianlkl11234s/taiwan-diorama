# 某處美術工程交接

起點為工作區 origin/main 與 work 的 b34c8ec，分支 codex/somewhere-art-direction。未合併、推送或部署。所有成果均在雲端。圖庫與報告位於 work/art-direction，原圖與範圍請求快取不入 Git。

## P0 環境

Node 24.22.3、npm 11.19.1、Playwright 1.66.1、Chromium 156、FFmpeg。4 CPU、16 GiB、約 30 GiB 可用磁碟。npm ci --cache ./work/npm --no-audit --no-fund 及 npm run build 通過。瀏覽器套件由環境預裝，ci 後需恢復。WebGL 2 有 SwiftShader 與 Mesa llvmpipe，皆為軟體。正式站 200，GitHub Pages 測試站與建物 v7、OSM v1 Range 206，詳 reports/network.log。開發模式 /web/backend.json 代理無後端回 502，動態 JSON 匯入 MIME 不符，正式取景改用建置版。試拍信義底座出框，已加遠全景。九份朝山坡拍，池上向東取較大範圍，蘭嶼改取西側海岸。動態資料使用專案來源，腳本以 URL 及 Range 快取，失敗需讀執行記錄。

高雄港海域 https://tiles.itsmigu.com/bathy/13/6832/3568.png 回 404。保留 HTTP 狀態後，原生 readDEM 正常取用 https://tiles.itsmigu.com/bathy/12/3416/1784.png (200)。未更改水體或地形判斷。

已用 Mesa 完成並檢視 6×18 原版基準，768×432。九份坡地朝北看入聚落，池上 343 筆農地與山腳並存，港區可見船與岸橋，蘭嶼 318 筆房屋含海岸、聚落與山稜。原版清晨與日出近似，港區西岸有淺色碎面，夜裡山坡非常暗。參數與 JPEG 由 scripts/art/render.mjs baseline 記錄。原版須用 b34c8ec 的建置，腳本使用本分支版本。

## P1 天文與操作

web/solar.js、solar-clock.js、main.js、viewer.html、layout-study.js。node scripts/art/solar-test.mjs 與 PYTHONPATH=work/art-solar/py python scripts/art/solar-test.py 通過，含 UTC、臺北、洛杉磯程序時區，誤差見 ART-SOLAR.md。信義中景 6 時間已實拍，日出 −0.833° 主光 0，黃金時刻 4° 主光 3.9。初版清晨／藍調與夜色太接近，P2 再平衡。舊暮色、光比、陰影測試通過。保留藝術模式與棚燈優先，未計算框外地平遮蔽。

## P2 空氣

web/air.js、weather.js、main.js、viewer.html。node scripts/art/air-test.mjs、node scripts/verify/verify_snow.mjs 通過。池上中景 4 張已檢視，薄霧在遠丘可見，田界仍可讀。P1 清晨過暗，已延長曙暮光、藍調增加淡藍補光並暫時壓低窗燈。原版雲影會扣整體亮度，現改由局部直射光負責，消除雲影跨 48 秒跳動。補拍九份多種天氣與最終六景。

## P3 街廓配色

web/finishes.js、facades.js、main.js。node scripts/art/palette-test.mjs 及 verify_facades 通過。九份補看 6 種天氣，雨後有斜光、下雨時山體較冷。台南 14:00 三組初拍，大量實有色與淺水泥讓三者差異偏小，已提高記憶的褐色暖調、稍加原色彩度，保留台灣印象為微縮街景預設，未增加重複主題。以地理街廓、用途與屋頂形制推估，不稱逐棟衛星實測。

## P4 工藝

web/craft.js、geometry.js、studio.js、styles.js、textures.js 與 main.js。node scripts/art/craft-test.mjs 通過。確認台南改色版 3 張與信義白模、卡紙、樹脂、木框、移軸、青苔 6 張有模型。白模沿用浮空構圖，卡紙暖色桌面最能看出接觸影，棚拍偏亮。432 px 高全景中紙纖維和景深差異小，材質近看更明顯，未增加遠景噪點。詳 ART-CRAFT.md。

## P5 生活

web/alive.js、main.js、rice.js。詳 ART-LIFE.md。四組內附地景各逐格驗兩輪，node scripts/verify/verify_alive.mjs 通過。精緻模式九份近景比對鳥群及蒸氣前後，白牆背景下加深翼尖，蒸氣仍刻意淡。動態生成的九份和高雄港各看四個時段，山城路燈清楚，港區西側淺灘破碎，維持原水體判讀。日照滑桿變更時即時定位，避免跨午夜拖曳時跑過完整白天。下一步為 P6 成對拍攝與影片。既有形狀測試指定 Mac Chrome Metal，雲端待改用 EGL 重驗。

## P6 實拍檢查點

六景 108 張 final 與 108 張 baseline 已完成檢視，圖庫的鏡位、主光和資料檢查通過。拍攝建置為 59c3847。曝光精修只影響 −0.833° 以上至 3.9° 以下的過渡區，六個固定時段不受影響，另有時間標籤與獨立微風開關修正。九份內附包經 UTC Chromium 實測暫停、繼續、從頭、手動接管、即時與固定時間互斥。卡紙主題連續 2305 個時間點驗主光與曝光，另以微縮街景取樣檢查。見 reports/clock-panel.json 和 solar/panel.png。

高雄港第一版第 280 到 285 格的全圖平均亮度由 116.6 暫降至 108.5，太陽幾何高度開始轉正前，原本的曙暮天空補光先退掉。web/twilight.js 保留低角度補光到直射可見，重拍後第 285 格為 113.8，未改變太陽方位、時刻或直射門檻。兩段過渡含前後控制格用 render.mjs horizon harbor 重拍。新建置重跑 film 即可獲得修正，不需二次合成。

### 版本與重現

|節點|用途|
|---|---|
|b34c8ec|基準程式，六景原圖、舊主題和效能對照|
|2a15f6f|P0 雲端取景與驗收工具起點|
|eca811c|P1 日期、時間與天文位置|
|242f46e|P2 山嵐、雲影、天氣|
|77ed606|P3 街廓試色|
|de2c162|P4 工藝、接觸影與底座|
|59c3847|P5 生活，P6 主驗收六景與影片初拍建置|
|本交接所在分支的 P6 提交|時間標籤、風與地平線修正，重拍過渡格、精選大圖、三星、材質對照與效能測試|

測試工具的 revision 預設取執行時的 HEAD。未提交的精修建置仍記錄父版本 59c3847，以上表的建置說明為準。重現舊版一定要另外指定 REVISION 和 BASE。渲染檔不入 Git，環境清除前下載 ZIP、Git bundle 或 patch。

Linux 需安裝 Chromium、Mesa EGL、curl、FFmpeg、Python 3、Pillow、DejaVuSans 字型。使用雲端測試環境的 Playwright 或於 ci 後另裝測試套件。從根目錄執行以下指令。基準另在乾淨的 b34c8ec 工作樹建置並以 4391 提供其 dist，所有驗收腳本均從本分支工作樹執行。正式站不用更新。

```sh
npm ci --no-audit --no-fund
npm install --no-save --package-lock=false playwright@1.66.1
npm run build
npm run preview -- --host 127.0.0.1
```

另開終端。CHROMIUM 可指定瀏覽器路徑。頁面以 UTC 執行，雲端透過 curl 轉送指定公開圖磚域的範圍請求，於 work/art-direction/cache 依 URL 及 Range 分開存放，保留原 HTTP 狀態。重現時若上游資料變動，須先比對資料版本，避免混用不同日期的快取。重跑 film 時同 revision、畫寬、取樣步長相同會讀取既有的 samples.jsonl 和 JPEG，不同建置請指定正確 REVISION。

```sh
mkdir -p work/art-direction/reports work/art-direction/solar
python -m pip install --target work/art-solar/py ephem==4.2
PYTHONPATH=work/art-solar/py python scripts/art/solar-test.py >work/art-direction/reports/solar.json
bash scripts/art/regression.sh >work/art-direction/reports/regression.txt
PANEL=work/art-direction/solar/panel.png node scripts/art/clock-test.mjs >work/art-direction/reports/clock.json
for stage in baseline prior perf-before; do
  case "$stage" in
    baseline) set -- ;;
    prior) set -- xinyi ;;
    perf-before) set -- tainan ;;
  esac
  REVISION=$(git rev-parse b34c8ec) BASE=http://127.0.0.1:4391 node scripts/art/render.mjs "$stage" "$@"
done
node scripts/art/render.mjs solar xinyi
node scripts/art/render.mjs atmosphere chishang
node scripts/art/render.mjs weather jiufen
node scripts/art/render.mjs colors tainan
node scripts/art/render.mjs materials xinyi
node scripts/art/render.mjs craft xinyi
node scripts/art/life-shots.mjs jiufen
node scripts/art/render.mjs final
node scripts/art/render.mjs blind
W=1536 node scripts/art/render.mjs prints
node scripts/art/render.mjs film
node scripts/art/render.mjs perf-after tainan
python scripts/art/sheet.py baseline
python scripts/art/sheet.py final
python scripts/art/screening.py
python scripts/art/review.py
python -m http.server 4394 --bind 127.0.0.1 --directory work/art-direction
```

第三個終端執行 `node scripts/art/gallery-test.mjs` 以及 `python scripts/art/package.py`。圖庫使用相對路徑，解壓後由 index.html 進入。雲端受管理 Chromium 禁止 file 導覽，因此以環回靜態伺服器測試。影片為無聲 H.264。若瀏覽器不支援此編碼，可用支援 MP4 的影片播放器開啟 videos。重現前可在每個取景指令指定末尾地點，例如 `node scripts/art/render.mjs final lanyu`，方便先檢查一個樣本。

### 最終影片檢視與回歸

- P6 的 a610fde 完成圖庫、地平線修正和獨立風控制。六個正式鏡頭皆由瀏覽器實際輸出，每秒 24 個不同時間點，未抽格、未插值。信義、九份、台南、池上、蘭嶼各 192 格，高雄港 1,152 格。五段短運鏡取循環中的觀察片段，只有高雄港是頭尾連續的完整日夜。另剪成蘭嶼、池上、信義、台南、港區、九份各八秒的無聲選輯。受限於 4 核軟體 WebGL，影片為 768 × 432，六張精選 JPEG 另以 1536 × 864 重繪。
- 高雄港中景在相同城市時間重取 0、1152、2304，JPEG 雜湊相同，1151 與 2303 也相同。重取第 0 格與最初載入後第一張 JPEG 仍差每頻道平均 0.018–0.023 階，沒有宣稱跨載入像素完全確定。重取 1151 → 0 的平均絕對 RGB 差為 0.167、0.141、0.172 階。圖像檢視未見跨午夜跳色。看過早晚轉場、船與岸橋、鳥群與蒸氣取樣、縮時與剪輯的接觸表。
- 第一版影片逐格檢查時另發現 359 → 360 與 774 → 775 的切換。場景經過柔光門檻時，原有直接輸出和 HDR 合成對霧色的處理不同。後續 P6 精修只在非節能的真實日照放映保留 HDR，日間跳過柔光抽取與模糊。第 359、360 格的亮度由 161.0、153.5 改為 161.0、161.4。原版的對照圖見 comparisons/motion-hdr.jpg 第一排，第二排為重拍。手動靜態、舊藝術光與檔案匯出不強制保留合成目標。reports/clock-hdr.json 記錄 UTC 瀏覽器再驗 2,305 個時間點，另在微縮街景 0、576、1152 取樣均使用四重取樣合成目標。
- 初次拍攝日照與過渡時段分屬三次建置。reports/film-harbor.json 保存初次全程統計。horizon-harbor.json 和 daylight-harbor.json 分別保存修正後的兩段地平線、白天影格。scripts/art/refine-film.py 檢查兩側控制格、鏡位、資料量和逐格太陽方向，再將同時間的 WebGL 影格合入，不以溶接或重複畫面補格。從目前分支重做可直接用 film 一次完成。檢視器將節能裝置的耗用置於優先，完整合成只在一般品質開啟。
- 28 組回歸通過，含城市、電影院、交通、鏡頭、天氣、植被、農田、建物、取景形狀、界面及輸出。六地以外另驗七景。指標與剩餘實機項目詳 [ART-PERF](ART-PERF.md)，後續 P7–P13 見 [ART-BACKLOG](ART-BACKLOG.md)。未修改水體演算法，未使用付費 API，未推送或部署。

### 交付狀態

P0–P6 的雲端工作已收斂。日間 HDR 補拍是在 a610fde 上疊加本次最後的 renderMain 修正，時間軸、鏡位、GIS 與畫質設定均不變。第 354–780 格含兩端控制格共 427 張，另有地平線 49 張。下午 774 → 775 格平均亮度差從約 7.76 降為 0.34。修正後的日夜縮時在日間保留合成記憶體與一次合成成本，ART-PERF 的固定正午靜態比較不包含這段放映成本。

- work/SOMEWHERE-review.zip 為含 MP4、圖庫、測量和歸屬文件的完整驗收包。work/art-direction/SOMEWHERE-pictures.html 是嵌入圖片的獨立版本。兩者不含原始圖磚或逐格影格。
- work/SOMEWHERE.bundle 含 b34c8ec 之後本分支的提交，在已有該基準的複本執行 `git bundle verify /path/to/SOMEWHERE.bundle`，再用 `git fetch /path/to/SOMEWHERE.bundle refs/heads/codex/somewhere-art-direction:refs/heads/review-somewhere` 取到新的檢視分支。work/SOMEWHERE.patch 是相同修改的另一種交付方式，不要再重複套用。
- 下一步在實機確認 GPU 表現、長時間反覆換景記憶體與高解析輸出。優先檢查低耗電模式與大量建物，薄霧、長影和夜間山坡要另視裝置螢幕校準。真實地形遮蔽僅由框內投影近似，沒有跨框地平線求解，屋頂色及生活時間皆為示意。P7–P13 尚未開發。
- 最終 FFprobe 與整段解碼通過，港區末格與首格的 160 × 90 灰階平均亮度差約 0.039／255。完整圖庫逐一切換解碼 108 對並播放各 MP4，獨立版同樣驗 108 對、放大、關閉及 390 px 版面。原始記錄為 reports/gallery.jsonl。

## P6 追加驗收　城市夜間作息與台南美術館

在 d3f18db 上新增兩次修改。c19b382 在 web/tainan-art.js 建立兩館，web/landmarks.json、landmarks-geo.js、gen/geom.js、gen/build.js、main.js 負責新舊資料包、選框、攝影捷徑與海報標題。feda4a1 更新 web/alive.js、finishes.js、main.js、xinyi.js、solar-clock.js、viewer.html 和 scripts/art/evening*。詳見 [操作與作息](ART-LIFE.md)。

- 以微縮街景原色測試。20:45 看店面與辦公樓，22:30 商辦與店家退光，00:00 到 02:30 留少量值班窗、街角與路燈。真實日照快捷鍵採臺灣時間，六個區域均驗證 20:45、00:00、02:30 的點擊與顯示。舊藝術時間和日夜縮時共用作息函式。實際作息、美術館造型及高度均為推估。自動交通亮度依時段改變，手動開關優先。
- 原二館從平頂單量體改為錯層白色展間、透空五角形棚架與入口階梯。初版的樓梯頂端少了開口，補上玻璃門廳與簷棚。原一館拆出沿街舊館、轉角門廳、天井和新館。測得兩館網格各 4,192 與 3,572 三角形，合併進既有建物幾何，無額外模型下載。邊界檢查保守，完整保留基地安全半徑才替換。以真實圖磚確認兩館各匹配一筆，且兩個攝影捷徑的目標分別對準錨點。
- 信義初版商街光暈太寬，第二輪減低路面與天光增益，減少高樓過曝。使用 2026-10-01 固定 1152 × 648 畫面，關外罩、車流光軌。以 JPEG 解碼灰階 0–255 衡量畫面，不代表實際照度。舊版 20:45 與 02:30 的全圖平均為 53.02、45.39，新版為 68.86、39.38。101 塔身固定區域 x 590–619、y 115–366 於 18:25、20:45、22:30、00:00、02:30 為 169、156、117、68、54。23:59 → 00:00 逐像素平均絕對差 0.538，正午改前改後為 0。
- 台南、九份、池上、高雄港、蘭嶼均檢查 20:45 與 02:30。蘭嶼整體平均亮度差僅 0.77，變化集中在聚落與道路。高雄港海域同 P0 沿用既有父圖磚回退。圖庫共 26 張新版、10 張舊版，兩版配對的相機、太陽時間、建物數和地形頂點數相符。390 px 離線圖庫逐頁解碼通過。按鈕可切時段或版本。原 P6 的 108 組圖與影片保留原版本，這一輪未重錄。出圖後簡化重複計算並使縮時車流光軌也隨作息變淡，固定圖中光軌關閉。
- npm run build、evening-test、verify_alive、verify_twilight、verify_facades、verify_camera_floor、verify_landmark_roofs、verify_city_motion、palette-test、solar-test 均通過。最後建置以 UTC 瀏覽器重驗 clock-test 2,305 次，含暫停、重播、真實日照及跨日。台南夜間同鏡位的幾何及貼圖計數均為 125、17，信義街廓由 108、18 變成 107、18。計數受延後生成與快取影響，不可換算為 GPU 速度。尚待實機換景、手機記憶體、獨顯幀率及校色，未調整框外地形遮蔽，P7–P13 維持待辦。

重現時先建置 d3f18db，另存舊版並以環回 4395 提供。新版使用 npm run build 和 npm run preview 的 4386。由新版目錄執行以下指令。需要專案依賴、Playwright、Chromium、Pillow 和 NumPy。快取位置同 P6。

```sh
node scripts/art/evening-test.mjs
BASE=http://127.0.0.1:4395 node scripts/art/evening.mjs before
node scripts/art/evening.mjs after
node scripts/art/evening-gallery.mjs --test
python3 scripts/art/evening-report.py
PANEL=work/evening/clock.png node scripts/art/clock-test.mjs
```

work/evening/SOMEWHERE-night.html 可獨立檢視。work/evening/SOMEWHERE-night.zip 另含報告、相機記錄、圖資歸屬、從 d3f18db 開始的增量 patch 和從 b34c8ec 開始的整個美術分支 bundle。二選一使用，圖磚不隨附。此為雲端工作區成果，需留存時請下載。未推送、合併或部署。

## 信義從日落到日出，路燈清冊與商圈步行照明

在 5192f41 上新增 c877bf7。這一輪只重拍信義。動態生成與既有包的照明改動可用在其他地區，尚未逐區重拍。P7–P13 狀態不變。

- web/data-sources.json、gen/sources.js、gen/build.js、main.js 從 [Mini Taiwan Pulse](https://github.com/ianlkl11234s/mini-taiwan-pulse) 讀取 county_streetlights 點圖層。臺北市使用[公園路燈工程管理處清冊](https://data.gov.tw/dataset/128270)，授權見 data/SOURCE.md。圖磚可缺，用既有道路規則補足。舊包提早讀取圖磚，等 POI 就緒再換光照貼圖，避免著色器初始化期間才開始讀取。內附象山信義包測得 7,751 個可用位置，封鎖外部連線仍能以路網出圖。
- web/plaza-lights.js、textures.js、road-details.js 合併同址、排除水面及建物，清冊點 23 公尺內不重放道路光點。基於商業 POI、商用建物輪廓與步行路網，優先補廣場、步行道，再補大型商場外緣。距清冊點至少 10 公尺，推估點互距至少 14 公尺。共用原有光照貼圖與近景燈具實例。低功耗模式略過新增燈柱。lab=plaza:0 可切回既有路網示意。
- 信義中心 121.5645,25.0335，邊長 1.4 公里。2,199 棟建物。圖磚原始座標去重後 3,553 處，局部公尺座標取整至 0.1 公尺及裁邊後 3,550 處，採用 3,262 處。額外 128 處推估補光中有 77 處沿步道。單點可能有多盞燈。未取得私人廣場實測照度、燈位或營業時段。[臺北市商圈介紹](https://data.gov.tw/dataset/134942)與[全國商圈盤點清冊](https://data.gov.tw/dataset/103804)的下載端回傳 403。[土地使用分區](https://data.gov.tw/dataset/121998)為法定規劃。以上三者皆未用於推估，後續可比對可定位的商圈範圍與店家密度。
- 固定鏡位、關閉車流光軌和外罩。臺灣時間 2026-10-01 17:00 至隔天 06:30，共 343 格，18 fps，19.06 秒。每格核對日期、實際太陽高度、相機、雜湊與時序。日落日出附近每格 75 秒，18:30 起每格 150 秒，00:30–05:00 每格 300 秒。23:57:30 → 午夜的平均絕對灰階差 0.715，前後一步分別 0.730、0.705。最大差 4.48 在 05:36 左右。17:45–18:00 塔樓和街道亮燈較集中，下輪可將不同街廓和樓層的亮燈起點稍微錯開。保留午夜後的步道照明。
- 1152 × 648 對照中，101 前廣場區塊 x 506–653、y 360–401 於 20:45 平均灰階從 33.22 提高到 71.89，02:30 從 19.88 到 34.62。20:45 全景從 68.85 到 71.37。以上均為 0–255 影像值。五組相機及日照一致，兩版各 119 幾何、18 貼圖。全景影片在加近景燈柱及內附包回補前開始算圖，該距離燈柱隱藏，加完重拍全景的平均 RGB 差約 0.024／255。雲端軟體渲染 458 秒，另計載入和編碼，不代表實機速度。未測實體手機及獨顯。
- 建置、以下腳本、FFmpeg 全片解碼均通過。390 px Chromium 兩個版本均通過播放、同步時鐘、半速、六處跳轉、逐格與十張圖滑桿檢查。雲端瀏覽器限制 file URL，以攔截 HTTP 載入檔案內容測試。所需工具沿用 P6，另需 FFmpeg 含 libass 與 libx264、Noto CJK、DejaVu、Pillow 和 NumPy。先 npm run build，再以 npm run preview 於 4386 提供建置檔。重拍不同版本前另存 work/plaza/frames，避免沿用續算檔。

```sh
node scripts/art/plaza-test.mjs
node scripts/art/solar-test.mjs
node scripts/art/evening-test.mjs
node scripts/verify/verify_road_details.mjs
node scripts/verify/verify_alive.mjs
node scripts/verify/verify_transit.mjs
node scripts/art/lamp-pack-test.mjs
node scripts/art/plaza-shots.mjs
node scripts/art/xinyi-night.mjs
python3 scripts/art/xinyi-encode.py
node scripts/art/xinyi-review-test.mjs
node scripts/art/xinyi-review-test.mjs --single
```

成果在 work/plaza 內。Xinyi-1700-0630.mp4 為無聲縮時，Xinyi-review.html 為單檔圖庫，Xinyi-night-review.zip 含 index.html、影片、比較圖、記錄、來源、從 5192f41 起的增量 patch 與從 b34c8ec 起的分支 bundle。兩種 Git 還原方式擇一使用。未附圖磚、未推送、未合併或部署。

## 城市燈光盤點與四地生成實驗

基準 c720efa，實驗 41efc7d。規則、樣區清冊覆蓋、十四類配燈建議和待辦見 [LIGHTING.md](LIGHTING.md)。實驗畫面需在微縮街景加上 `lab=lighting:1`，預設畫面保留。沒有地名條件或場景專用燈位。未合併、推送或部署。P7–P13 狀態不變。

- web/lighting-study.js、plaza-lights.js、arcade.js、textures.js、main.js 加入分層光池與騎樓局部照明。city-details.js、transit.js、vernacular.js 讓部分燈箱和橫招跟隨打烊。燈種、燈高和功率覆蓋度見 work/lights/inventory.jsonl。原清冊有位置但缺少光色和配光，亮度與作息皆推估。
- 第一版幹道過白，入口偏暗，櫥窗過亮，凌晨有亮招牌。第二版調暖幹道，修正入口光域、燈箱與櫥窗。最後一輪在無清冊、低密度場景調低遠離建物的推估路燈，重拍符合條件的池上。其他三區不觸發此條件。六個鏡位各有 20:45 和隔天 02:30 的實驗開關對照，另有四區正午對照。畫面使用同次載入的模型，固定相機、種子、日期，關閉玻璃外罩和光軌。
- Playwright、Chromium、雲端軟體 WebGL 完成 16 組 1024 × 576 對照，無著色器錯誤。四區正午解碼灰階差均為 0。台南騎樓凌晨灰階大於 245 的像素從 4,724 降至 0，信義騎樓從 5,654 降至 0。這只是畫面比較。互動單檔以離線 HTTP 攔截測過 390 px 寬度、24 張圖、時段、切換與滑桿。新增一張 1536² RGBA 遮罩與每頂點 8 bytes，詳見盤點。未測實機幀率、雨中同步、所有樣式、手機 GPU 或新版整夜縮時。下一輪先做辦公樓層錯峰、逐店招牌同步、燈頭和受光位置一致，再處理反射遮擋。
- 工作區成果在 work/lights/review/Somewhere-lights.html 及 work/lights/Somewhere-lighting.zip。壓縮檔含圖庫、原圖、記錄、盤點、來源、增量 patch 和完整分支 bundle。圖磚不隨附。增量起點 c720efa，分支起點 b34c8ec，擇一還原。

重現依賴同前一輪，先 npm run build，另開 npm run preview 於 4386。圖磚快取沿用 work/art-direction/cache。驗證指令均已通過。

```sh
node scripts/art/lighting-inventory.mjs
node scripts/art/lighting-test.mjs
node scripts/art/plaza-test.mjs
node scripts/art/evening-test.mjs
node scripts/art/solar-test.mjs
for test in facades road_details transit city_details signs vernacular twilight alive
do
  node "scripts/verify/verify_${test}.mjs"
done
node scripts/art/lighting-shots.mjs
python3 scripts/art/lighting-metrics.py
node scripts/art/lighting-review.mjs
```

## 城市分時照明正式版

從 21f1795 接續，程式檢查點 422acd9。一般使用者選「微縮街景」即可看到新版。規則、配燈參考與估計限制見 [LIGHTING.md](LIGHTING.md)。圖資發布權利仍以 data/SOURCE.md 和各來源為準。建置包放在 work/release/Somewhere-city-build.zip，需透過 HTTP 服務存取，生成地景仍需原有圖磚服務。保留在獨立分支，沒有對外發布。

**看畫面**　work/release 的 Xinyi-1700-0630.mp4 是固定鏡位無聲縮時，Xinyi-comparison.mp4 左側為上次縮時，右側為正式版。Xinyi-review.html 已內嵌影片和六組前後對照，可以半速、跳時刻、左右鍵逐格看。stills/Somewhere-lights.html 收錄四區、八個觀察項目與兩個時刻，左側僅關閉新材質以保留同樣的近景燈具。兩種對照的基準不同。

**拍攝條件**　臺北信義 121.5645、25.0335，邊長 1.4 km。日期 2026-10-01 17:00 至 10-02 06:30，日落 17:41，日出 05:46。以臺灣時間逐格取樣太陽方位和高度，使用已有的日夜配色及曝光，關閉外罩與車流光軌。渲染 896 × 504，下方另加 72 像素的時鐘。每秒 18 格，日落和日出前後每格 75 秒，晚間 150 秒，00:30 至 05:00 為 300 秒。這是藝術化選框的模擬，沒有真實攝影或即時店家資料。

**樣區及限制**　信義 2,199 棟，3,550 筆候選路燈中採用 3,262 個位置，另推估 30 個道路點和 128 個廣場、步行及入口點。全區 204 面騎樓有 428 個分間，含其他店面一共 458 個外溢光源。近景 2,196 組實體燈，會排除離車道、建物、水面或其他燈桿太近的候選點。台南、池上沒有清冊點，九份有 666 個可用位置。省電模式九份保留相同光池，近景實體燈從 698 組減至 550 組。兩張新增貼圖的名目容量約 16 MiB，省電模式約 4 MiB。雲端 Chromium 以 Mesa 軟體 WebGL 2 執行，測試期間多場景同時渲染，離線輸出每秒 18 格與瀏覽器即時幀率無關。未在實機量測行動 GPU、電力或 GPU 常駐記憶體。

**重跑**　先執行 `npm run build`，以 `npm run preview -- --host 127.0.0.1 --port 4386` 在雲端服務 dist，另開終端執行以下指令。重拍時選新的 OUT 目錄，避免混用不同建置的檔案。無上一輪素材仍能輸出單版 MP4。比較頁和雙片比較需要上一輪同鏡位和時間軸的素材，預設 BEFORE=work/plaza。環境需有 Chromium、Playwright、Python、numpy、Pillow、FFmpeg、libass 和 Noto CJK 字型。

```sh
node scripts/art/lighting-test.mjs
node scripts/art/lighting-clock-test.mjs
node scripts/art/lamp-pack-test.mjs
for test in plaza solar evening palette craft air
do
  node "scripts/art/$test-test.mjs"
done
for test in facades road_details transit city_details signs vernacular twilight alive
do
  node "scripts/verify/verify_${test}.mjs"
done
export OUT=work/night-repeat
node scripts/art/xinyi-night.mjs
python3 scripts/art/xinyi-encode.py
python3 scripts/art/xinyi-compare.py
node scripts/art/xinyi-review-test.mjs --single
ECO=1 OUT="$OUT/eco" node scripts/art/lighting-shots.mjs jiufen
export OUT="$OUT/stills"
RAIN=1 node scripts/art/lighting-shots.mjs
python3 scripts/art/lighting-metrics.py
node scripts/art/lighting-review.mjs
```

**本輪檢查結果**　建置成功，dist 與交付站台檔案一致。原有 gate.js 載入方式及大型分塊仍可能產生 Vite 提示。15 組 Node 測試、WebGL 商戶與樓層時序、內建信義線上與無網路回退、近景 15 批店面材質、雨夜與白模切換、九份省電及四區 20 組材質比較通過。四組正午對照灰階差為零。檢視器單檔與相對路徑版本通過跳時刻、半速、逐格、12 張圖片和 390 px 寬度測試，四區圖庫 32 張照片均可解碼。兩支影片各 343 格，通過 FFmpeg 完整解碼。相鄰原始畫面的平均灰階絕對差，午夜前後均約 0.67／255，峰值在日出前 05:38，為 4.74／255。每格的時間、太陽、鏡位、雜湊和記憶體計數見 timelapse.json，亮度見 review.json。

**版本對照**　長片使用開啟分時照明預設的建置。渲染期間又補上近景專用店面、橋面配光、濕地遮擋及近景燈牌斷電處理。無雨全景不含上述店面或高架車道頂面。補完橋面及濕地等修正後用相同鏡位抽拍 8 格，對應平均灰階絕對差最高 0.020／255。近景燈牌的最後調整另以交付建置的內建信義區離線測過。四地定格取自加強雨中公燈遮擋及橋面配光前，驗收用的材質對照不代表逐像素重播。詳細說明見 work/release/QA.md。

## P0–P6 上線與 P7–P8 分支

經使用者授權上線後，PR #29 已合併至 dev 的 2cf578c，再透過 PR #30 合併至 main 的 3e59538。GitHub Pages 發布成功，兩份 HTML 與 187 個 JS 和本機發布版一致。Cloudflare 的 somewhere.itsmigu.com 在這次檢查時仍使用 viewer-BQxYRF4s.js，發布版為 viewer-Baqymuxj.js。Wrangler 未登入，正式網域尚待有權限的部署環境發布。私人部署包 work/exhibit/release/Cloudflare-3e59538.zip 已檢查 ZIP 並完成 Wrangler dry-run，內含發布版 dist 和 110 個舊場景檔，排除後續開發。請勿拿 P7/P8 分支的建置結果覆蓋此包。

P7 和 P8 接在 dev 的 2cf578c 上，分支 codex/collection-terrain，程式檢查點 e1adcb5。仍在雲端分支，尚未發版。這一節更新前面各輪的發布與待辦狀態。

### 操作

1. 生成地景後選「工具 → 攝影 → 藝術構圖與地形標本」。選「自動全景」或「走近取景」，可繼續旋轉和調整時刻。可先在光線工具指定日期。選「回到構圖前」回復原視角。
2. 同一面板選等高紙雕、木雕、半透壓克力、地質分層、懸浮地景或拼圖標本。調整層間距後放開滑桿。選「原始地景」返回。標本模式保留原始場景並暫時隱藏，以免切片和建物穿插。GLB 保留分件和底色，程式木紋與透明光感以網頁為準。此時不提供水密 STL。
3. 右上角「收藏畫面」後開「我的展間」，或在「換地點」中選展覽模式。使用既有 diorama.savedViews，舊收藏沒有縮圖也能開啟。縮圖、展籤和重建連結存在該站的本機瀏覽器，無跨裝置同步。空間不足先嘗試略過新縮圖。日後圖資更新可能改變重建畫面，請另存圖片保留當下成品。

### 生成規則與範圍

- web/collection.js 先讀 sceneProfile、高差、密度、最高建物及海面占比。再比較 composeShots 的可見度、遮擋、留白、街道或水岸引導、模型底座和日照分數。每八分鐘取樣當地日出至日落，平衡主體方位、太陽高度與側光。全景及近景分開選，無可用近景時退回全景。相同輸入下，重新取景不會用上一次作品的光線作起點。色彩用既有原色、柔彩與暖褐三套建物處理。展籤短文採類型模板，沒有推測地方史。
- web/terrain-art.js 在選區高程上取 97 × 97 格點，海底裁至海面。用三角形等值線、邊界閉合、洞與多邊形裁切，生成最多十四層的獨立立體網格。加上木底、黃銅嵌線，拼圖以共用榫接曲線切成四區。低起伏減少層數，平地保留單片。高程垂直比例、色帶及間隔供展示，不能當成地質測量、材質鑑定或製造用公差。標本初始時刻統一為 09:15，便於比材質。
- 未在生成器為樣區指定角度或時間。樣區名稱和位置只出現在取景腳本。實測七塊地，不代表全臺每個選區皆已驗收。非常狹長的選區、複雜孔洞、不同手機 GPU 以及長時間連續重建仍待更多實機驗證。

### 驗證與重現

在具備 Chromium、Playwright 和專案依賴的 Linux 環境執行。靜態預覽用獨立目錄，不在渲染中重建該目錄。

```sh
node scripts/verify/verify_collection.mjs
node scripts/verify/verify_scene_profile.mjs
node scripts/verify/verify_compose.mjs
node scripts/art/solar-test.mjs
npm run build -- --outDir work/exhibit/studio
python3 -m http.server 4421 --bind 127.0.0.1 --directory work/exhibit/studio
```

另開終端機執行以下指令。

```sh
BASE=http://127.0.0.1:4421 OUT=work/exhibit/final SHELF=pinglin node scripts/art/exhibit-shots.mjs
node scripts/art/exhibit-gallery.mjs work/exhibit/final
node scripts/art/exhibit-check.mjs
node scripts/art/exhibit-plates.mjs work/exhibit/final
```

取景固定 1120 × 800、2026-10-17 臺灣時間。原景是預設鏡頭與風格搭配正午，P7 會一併改變鏡頭、配色、時刻。關閉動態車流，固定城市動畫取樣點。這是整體作品比較，無法單獨歸因於鏡頭。三組標本取自坪林、九份和蘭嶼。保留原圖、JSON、圖庫、GLB 與操作驗收截圖在 work/exhibit 下，未提交至 Git。

### 本輪驗收與修正

- 實拍後提高山區近景對底邊空白及地景覆蓋的要求。坪林原先只取到邊緣山頭，修正後拍到河曲。高樓需保留塔尖上方天空，6745b00 讓此類鏡位使用原有主體完整度評分。蘭嶼兼有高差和海面，另依海面占比識別山海交界。
- 建置、日照 24 個地點日期組合和 240 個太陽位置、構圖、場景分類、切片及展覽測試均通過。坪林拼圖輸出 GLB 2.0，有 44 個獨立網格。實際開啟「工具 → 攝影」後，從展間點回已收藏的拼圖，比對鏡頭座標、日期、時刻、配色、取景模式、材質和間距一致。離線圖庫在 Chromium 以 1320 px 與 390 px 測試，檢查各圖解碼、對照及下載指向。雲端瀏覽器限制 file 協定，測試將單檔內容載入空白頁，不需對外連線。
- 首輪池上拍攝期間重建目錄，請求中的 farm-worker 暫時 404。最終池上另以穩定建置重拍，確認 worker 回 200。高雄港的 13 級水深圖磚 6832/3568 仍回 404，沿用專案既有低一級回退。這些資料不適合實際航行。
- 補充測試使用 2 km、97 × 97 的合成起伏面與方形、圓形、凹多邊形三種輪廓。雲端 4 核同時跑軟體渲染，切片單次 123–317 ms，拼圖切分及正體積檢查單次 184–1176 ms。這是開發機樣本，非瀏覽器幀率。切片只在首次要求時運算，材質與間距變更時重建網格，滑桿放開才處理。下一步優先考慮將拼圖布林運算移至 Worker 或快取四區遮罩，並測試低階手機。

## P9 紙上城市 · 動態試映

從 116cfbb 接續，沿用雲端的 codex/collection-terrain。P9 是可操作的試映，尚未發版。原始地景可以在「工具 → 電影 → 紙上城市」或「工具 → 攝影 → 藝術構圖與地形標本」開啟。放映器支援播放、暫停、重播、循環、進度拖曳、旋轉與 PNG 存圖。按返回或 Escape 離開。啟用系統減少動態時預設停在中段。離線展件需要 WebGL 2 及 DecompressionStream，可使用新版 Chrome、Edge 或 Safari。

### 六個段落

- 城市呼吸依離中心的距離錯開抬升時間，建物沿地基伸縮。鏡頭接近較高的建物後退回。
- 房屋漂浮將同一母建物的網格綁在一起。依固定種子分配升空順序與高度，地面留有屋基和路網。
- 街廓升空用 6 × 6 個地形單元錯開起降。這是抽象的方格街廓，尚未依路網切割真實街廓。跨格的建物由足跡中心決定所屬單元，因此可能露出邊緣或短暫穿插。
- 爆炸分解由下至上展示高程色帶、地圖印刷頁與建築。地圖使用原始街道、水面、土地利用及樹冠的簡化配色。
- 紙模型折疊先將高差壓扁，再收起六頁。山地與大型建物在折角附近可能重疊。
- 解構重組用錯開相位和旋轉讓各單元向外散開再歸位。動作為藝術設計，沒有剛體碰撞模擬。

### 檔案與重現

web/kinetic.js 讀取目前選區的高程、輪廓和建物網格。為減少對主檢視器的影響，另建 Three.js 放映器，深度與可見著色器共用同一套幾何變換，退出時釋放放映資源。選區輪廓與格線求交，單元內以 16 × 16 網格重取樣。離線版直接使用專案內附的象山信義、九份和日月潭三包，與正式檢視器的動態資料更新及地標修正可能有差異。配色和光影專為動畫設計，不跟隨真實太陽時鐘。全臺生成器可用同一入口，尚未全域抽測。

在已裝 Chromium、FFmpeg、Noto CJK、Playwright 及專案套件的雲端環境執行。影片擷取採 20 fps，六幕各五秒。互動版每段八秒，允許自選視角及切換地點。

```sh
node scripts/verify/verify_kinetic.mjs
node scripts/art/kinetic-build.mjs
node scripts/art/kinetic-film.mjs
node scripts/verify/verify_kinetic_film.mjs
node scripts/art/kinetic-cut.mjs
npm run build -- --outDir work/kinetic/verified
python3 -m http.server 4438 --bind 127.0.0.1 --directory work/kinetic/verified
```

另開終端機執行 `BASE=http://127.0.0.1:4438 node scripts/art/kinetic-check.mjs`。輸出位於 work/kinetic，Somewhere-P9.html 為獨立離線試映，Somewhere-P9-screening.mp4 附章名與地點，Somewhere-P9.mp4 是無字影像。原始幀與資料包副本不進 Git。

方形、圓形、凹多邊形已驗證投影面積、高程陣列不被改寫和每個三角形的單元一致性。離線試映用 Chromium 測三地六幕、播放與拖曳、循環切換、PNG 下載及 390 px 窄螢幕，不需要網路請求。手機版保留播放與拖曳，小於 416 px 隱藏存圖。大量建物及剪裁複雜的地點仍需驗證顯示卡負載及行動裝置效能。

兩個入口都實測可以開啟，分別用 Escape 與返回按鈕離開後，原檢視器的相機參數保持一致。600 張原始畫格逐張檢查，每段 100 張中有 99 張不同，第一張與最後一張的 JPEG 位元組相同。這個首尾檢查在加上段名及影片有損編碼前進行。

## P9 人走了以後，光還在

在 scripts/art/afterglow 新增固定鏡位的離線影片流程，沿用動態地景包、路網、場所與真實日照。台南中西區 24 小時試映，兩版共享 6,976 趟生成行程。工作區的 work/after/public 包含影片與前作放映室。重現步驟、跨地區測試及限制見[製作說明](../scripts/art/afterglow/README.md)。獨立實驗，沒有改正式檢視器或發佈至正式站。

## 非商業放映室

Pages 的公開入口為 [藝術放映室](https://ianlkl11234s.github.io/taiwan-diorama/art/)。根目錄進入 web 後，可在地圖左上與手機提示頁直接開啟。Vite 原樣複製 art 內已審查的靜態作品，正常建站不依賴工作區。主頁有三支台南對照影片，選集含七組前作。手機可透過 MP4 觀看紙上城市。若要將成品另存，使用各影片下載連結。大型離線 ZIP、圖磚快取、原始 GIS 與工作目錄不隨網站公開。

生成用的程式碼在 scripts/art。estuary 與 clockprints 保留當時的工作目錄相對路徑，請複製到 work/tide、work/time 後執行，避免把原始影格寫進版控。所有程式在雲端以專案根目錄為基準。

- 淡水雙片執行 render.sh 和 echo.sh。review.sh 與 build.mjs 另做離線版。
- 切片使用 render.sh、map.mjs、pack.mjs、shutter.sh、movie.sh。pack.mjs 核對信義和高雄港原始影格的雜湊，需有既有工作區影格庫。純線上播放不依賴這些原始檔。
- publish-exhibits.mjs 讀取上述切片、39 張 exhibit/prints 和 kinetic-build.mjs 產物，產生展間。publish-film.sh 在舊作已經由 afterglow/collection.sh 整理好後轉出有關鍵影格的 H.264 壓縮影片。保留來源署名、非商業和示意標示。
- 執行 npm run build，從 Vite preview 供應建置成果，再以 BASE 指定含結尾斜線的站台根網址，執行 node scripts/verify/verify_screening.mjs。測試含影片切換、分段讀取、作品及手機門口。
