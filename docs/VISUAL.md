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

## 要守住的事
- 分享網址、收藏與手動鏡頭優先，自動構圖不接管；手動拖曳後不再自動移動。
- 推估與示意的內容不寫成事實：店招不寫字，樓層與屋頂形式標為推估。
- `web/settlements/*.json` 的房屋位置與屋頂色系、`web/places/smelter.js` 的平面位置，都由正射影像判讀而來。影像本身不入庫，來源寫在 `data/SOURCE.md` 與模型頁的「資料來源與精度」。要整批拿掉時：`web/settlements/index.json` 改成 `[]`，刪掉另外四個 JSON 與 `web/settlements.js` 裡 `files` 的四行；刪掉 `smelter.js`，以及 `landmarks.js`、`index.js`、`labels.json`、`extents.json` 裡的 `smelter`／`ruins`。
- `web/world/*.json` 是固定日期的切片，不是即時天氣。

## 檢查
`scripts/verify/` 新增 `verify_{banks,compose,light_rig,lowroof,plaque,print,replay,road_widths,settlements,shadow_rig,smelter,twilight,ui_modes,vernacular}.mjs`，都不需要瀏覽器：`node scripts/verify/<檔名>`。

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
