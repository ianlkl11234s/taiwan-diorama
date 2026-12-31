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
