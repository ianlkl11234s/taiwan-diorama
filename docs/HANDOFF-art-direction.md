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
