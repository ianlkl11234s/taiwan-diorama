# 視覺品質批次（2026-12-23）

這一批改動集中在「看起來像不像一件微縮作品」，每一項都能用網址參數單獨關掉：`?lab=名稱:0`，多個用逗號隔開。除了底座銘牌 `plaque`，預設全開。

| 模組 | 做什麼 | 開關 |
|---|---|---|
| `web/shadow-rig.js` | 陰影偏移改用公尺計算；近看多一張只涵蓋焦點的細緻陰影 | `shadow`、`detail` |
| `web/light-rig.js`、`web/twilight.js`、`web/canyon.js` | 補光比例、日出日落、街谷遮蔽 | `light`、`expo`、`bounce`、`sunset`、`canyon` |
| `web/vernacular.js`、`web/arcade.js`、`web/lowroof.js` | 透天、公寓、騎樓、鐵窗、雨棚、頂樓鐵皮、斜屋頂 | `street`、`parts`、`roof`、`lean`、`lod`、`ease` |
| `web/settlements.js`、`web/settlements/*.json` | 山城聚落：補上圖資缺的房子、墓園、石階、燈籠 | `town` |
| `web/campuses.js`、`web/campuses/*.json` | 大學周邊：街屋、校舍樓高與外牆、樹、鋪面（流程見 `docs/CAMPUS.md`） | `campus` |
| `web/road-widths.js` | 沒標寬度的山路依房屋間距收窄；壓在路上的房角退到路緣外 | `widths`、`trim` |
| `web/places/smelter.js` | 水湳洞選煉廠遺址專屬模型 | （地標本身） |
| `web/compose.js` | 任意選區自動挑第一眼的角度、距離、時刻 | `compose` |
| `web/replay.js`、`web/world/*.json` | 資料回放：離線切片，關閉後完全回到自由創作 | 介面切換 |
| `web/print.js` | 海報、桌布輸出 | （匯出面板） |
| `web/plaque.js` | 底座銘牌。預設關閉，`?lab=plaque:1` 才畫 | `plaque` |
| `web/ui-modes.js`、`web/ui-modes.css` | 三種介面原型 | `?ui=work`、`photo`、`min` |
| `web/inland-water.js` 與水面著色器 | 湖岸斜坡、波紋、入夜水面 | `banks`、`seabed`、`ripple`、`mirror` |
| `web/main.js`、`web/textures.js` 的著色器 | 夜間光池與逐戶亮燈、草木地與樹冠、雨雲讓開鏡頭 | `night`、`dusk`、`cover`、`turf`、`leaf`、`clear` |
| 同上，小細節 | 牆面舊化、牆角亮邊、路緣石、柏油邊緣、坡地石砌基座、桌面柔影 | `age`、`bevel`、`curb`、`edge`、`plinth`、`table` |

## 戶外光影（2026-12-24，只用在「微縮街景」）

| 模組 | 做什麼 | 開關 |
|---|---|---|
| `web/sky-env.js` | 環境光由室內攝影棚貼圖換成隨太陽高度變化的天空與地面反光。玻璃、車漆、水面映出這片天，陰影的補光也來自它 | `sky` |
| `web/main.js` 建物著色器 | 帷幕牆整面反光、住宅窗戶反光，每片玻璃角度略有差異 | `glass` |
| `web/film.js` | 低角度陽光變暖、遠處有空氣、輕度調色 | `film`（關掉時整組戶外光影一起關） |
| `web/backdrop.js` | 模型後面的天空漸層與日落餘光 | 跟 `sky` |
| `web/car-light.js` | 行駛與停放車輛的影子、頭燈照在路面、尾燈與煞車燈 | 無 |
| `web/geometry.js` 的 `groundNormalTexture` | 地面法線逐像素取樣，低角度陽光下不再有大塊折面 | 跟 `film` |

- 天空貼圖的平均亮度對齊原本的攝影棚貼圖，所以曝光與光比不用重調。太陽方位只轉動貼圖，高度每變 0.75 度才重畫一次。
- 車影是由太陽方向解出來的，不進陰影圖；已在樓影裡的路面不會再暗一次。
- 傍晚會開啟柔光，走離屏合成，比白天多一道處理；低效能裝置不開。
- 玻璃只映出天空，不映出對面的大樓。
- 陰天和下雨時直射光大幅減弱，改由整片天空照亮，牆面不留金色日照。
- 原本的輪廓補光固定在太陽反方向，會在水面映出方向錯誤的白光，戶外模式關掉。波光只出現在太陽那一側，顏色跟著陽光。

## 雪與節慶燈飾（2026-12-25）

- 積雪在 `web/snow.js`：改 three 共用的打光片段，所有打光材質朝上的面都會蓋雪，新增的模型不必另外處理。例外用 `snowRule()` 標記：水面、玻璃罩、桌面、行人不積雪；車輛與列車不用世界座標的雜訊，否則雪斑會在車頂滑動。要在材質第一次編譯前標記。
- 地表的車道、牆頂的雪邊、窗台與切面上緣的雪層，寫在 `main.js` 各自的著色器裡。`?lab=snow:0` 整組不安裝。
- 雪景把太陽仰角乘 0.56、方位收窄為東南到西南，是視覺示意，不是臺灣冬天的實際太陽位置。
- 輪胎痕與路緣雪堆靠 `laneMap()`：每格存離路中心的距離與路寬，第一次下雪才產生。路口不畫痕跡，遠看淡成一片。車道數由路寬推估，不是實際車道配置。
- 雪夜會補月光，房子越稀的地方補越多；雪晴的陽光偏白，傍晚保留暖色。樹冠的積雪用平滑法線，用葉簇的細碎法線會變成一格一格。
- 燈飾在 `web/festive.js`，勾選才載入。燈串只掛在兩側都有房子的街，寬於 10 公尺的大馬路改沿兩側人行道掛；遠看時燈泡淡掉、改由光暈連成光帶；樹燈只掛在實際種出來的樹（`treeInst.userData.sites`），用原始樹點會有燈飄在空中；聖誕樹找離地標或中心最近的平坦空地，找不到就不放。
- 分享連結會記住天氣與燈飾。`?weather=snow`、`?weather=snowsun`、`&festive=1` 只在直接開 `viewer.html` 時有效，首頁網址不轉交。
- 晴天時積雪著色整段跳過：與改版前同鏡頭逐像素比，差異和同一版開兩次相同；每幀時間差在雜訊內。飄雪每幀約多 9 至 23%（臺北車站 1.6 km，Chrome，M3，機器有其他負載）。

## 要守住的事
- 分享網址、收藏與手動鏡頭優先，自動構圖不接管；手動拖曳後不再自動移動。
- 推估與示意的內容不寫成事實：店招不寫字，樓層與屋頂形式標為推估。
- `web/settlements/*.json` 的房屋位置與屋頂色系、`web/places/smelter.js` 的平面位置，都由正射影像判讀而來。影像本身不入庫，來源寫在 `data/SOURCE.md` 與模型頁的「資料來源與精度」。要整批拿掉時：`web/settlements/index.json` 改成 `[]`，刪掉另外四個 JSON 與 `web/settlements.js` 裡 `files` 的四行；刪掉 `smelter.js`，以及 `landmarks.js`、`index.js`、`labels.json`、`extents.json` 裡的 `smelter`／`ruins`。
- `web/world/*.json` 是固定日期的切片，不是即時天氣。

## 檢查
`scripts/verify/` 新增 `verify_{banks,compose,light_rig,outdoor_light,lowroof,plaque,print,replay,road_widths,settlements,shadow_rig,smelter,twilight,ui_modes,vernacular}.mjs`，都不需要瀏覽器：`node scripts/verify/<檔名>`。

## 畫質三級

| 效能設定 | 中景立體零件 | 近看陰影 | 用途 |
|---|---|---|---|
| 自動（輕量） | 不畫 | 不另畫 | 預設。轉動時每幀比改版前多約 2 至 4 毫秒 |
| 精緻 | 畫 | 畫 | 完整細節，主要鏡位比改版前慢一成以上 |
| 節能 | 依原本規則 | 依原本規則 | 小螢幕、低記憶體裝置自動選用 |

轉動時每幀的 GPU 完成時間（毫秒），2026-12-23 量兩次，每次 3 至 4 輪、同一瀏覽器交錯，信義場景，1440×900 兩倍像素：

| 鏡位 | 改版前 | 自動 | 精緻 |
|---|---:|---:|---:|
| 近景 | 9.6／9.9 | 13.9／13.9 | 13.1 |
| 中景 | 10.5／11.1 | 12.9／13.0 | 14.3 |
| 全景 | 9.7／9.5 | 11.1／11.8 | 10.6 |

精緻只量一次。量測時機器仍有其他工作，差一毫秒以內不算差異。

輸出圖片一律用完整細節（`fullDetail`）。`?lab=ease:0` 讓「自動」從完整細節開始，連續兩次拖曳跟不上才降為輕量。拖曳時降解析度與降級的規則由 `scripts/verify/verify_drag_resolution.mjs` 檢查。
