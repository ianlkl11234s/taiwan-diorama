# 從圖鑑進入地標街區

在桌機的[地標圖鑑](https://ianlkl11234s.github.io/taiwan-diorama/landmarks/)按「看 3D 對照」，進入同一處的 800 公尺街區。右上按「看原版街區」可退回，再按「看地標模型」切回。「圖鑑」會回到該張卡片。日照選單可試清晨 6 點、正午、下午 5 點半與晚上 8 點半。以當天的臺灣日期或原已設定日期計算。在手機或未開 WebGL 2 的瀏覽器，入口保留該地標的縮圖與對照連結。「在地圖取景」維持一般地圖的呈現。

首批取景為[臺博館](https://ianlkl11234s.github.io/taiwan-diorama/landmarks/#ntm)、[十三行博物館](https://ianlkl11234s.github.io/taiwan-diorama/landmarks/#shihsan)、[嘉義車站](https://ianlkl11234s.github.io/taiwan-diorama/landmarks/#chiayi)、[林百貨](https://ianlkl11234s.github.io/taiwan-diorama/landmarks/#hayashi)和[原臺南測候所](https://ianlkl11234s.github.io/taiwan-diorama/landmarks/#weather)。立面、色彩和比例均為建模推估。資料來源與非商業使用限制見圖鑑頁尾。

[香山車站](https://ianlkl11234s.github.io/taiwan-diorama/landmarks/#fragrant)保留圖鑑與原版。原始資料核對成功，但正式地圖的 clearStreets 在建物 14022365028040 的第一個外環點留出道路間距，東、北座標從（−7.6, −8.7）公尺變為約（−6.034, −8.998）公尺。兩次比對之間相差 1.59 公尺。重新審查需納入 fitRoads、fitDecks 和 clearStreets 後的完整輪廓以及站前路面。不能跳過原有檢查。

## 限制與回退

- 網址只接受一個 landmark，精確比對該卡片的完整經緯度、選區和圖層。原版網址帶 original=1。一般地圖、其他地點、舊模型、實驗室的 studio 參數都不會自動開啟。圖鑑與主站共用 web/places/landmark-studio/reviewed.js 的發行清單。若要停用某張卡片，可從清單移除對應 ID 後重新部署。
- 依 [六處資料核對](../landmark-studio/VIEWER-SAFETY.md)，在瀏覽器生成的地景包複本尚未改動前，核對來源、種子、圖資是否齊全、地標定義與原始場景資料的指紋。套用既有地標規則、排除地下建物後，再核對命中輪廓與唯一建物。既有計畫優先。只用建築外框交疊無法通過核對。
- 僅在成功建立模型與材質後，才替換該棟，重排屋頂和水塔的母棟索引。模型載入失敗或地景資料改版時，保留街區並提供原版按鈕。切換從原始包的另一份複本開始，沿用鏡頭、時間與日照日期，預覽固定使用城市原色。再次生成模型要等候，速度取決於裝置。
- 預覽可拖曳視角、縮放，原版才提供分色、插針和「我家」等選取功能。預覽時依移除前的建物順序生成屋頂配件。該地標的原配件會一起移除，周圍的立面裝飾與機車等可能因避讓而略有變動。
- 新增地點須有相對應的查核資料、模型載入函式、發行清單與實景回歸。公開頁面不附原始街區包。

## 重跑

先依地標工作室交接啟動本機預覽伺服器、取得六處工作資料包。執行下列檢查。未傳資料包路徑時第一個檢查只核對展項和選區。瀏覽器完整檢查另需要 Playwright 和 Chromium。

```sh
node scripts/verify/verify_landmark_editions.mjs work/landmark-studio/packs
node scripts/verify/places-runtime.mjs
node scripts/verify/verify_inland_water.mjs
node scripts/verify/verify_scene_profile.mjs
npm run build
node scripts/building-evidence/release/live/build.mjs --dist
npm run preview -- --host 127.0.0.1 --port 4386
```

在另一個終端機執行。指定 BASE 時要有結尾斜線。瀏覽器可利用雲端圖磚快取。模擬模型遺失的測試只攔截該測試瀏覽器的單一模型檔，再解除攔截。

```sh
export BASE=http://127.0.0.1:4386/
node scripts/verify/verify_landmark_scenes.mjs
node scripts/verify/verify_landmark_fallback.mjs hayashi
node scripts/verify/verify_roof_exhibit.mjs f126
node scripts/verify/verify_screening.mjs
```

## 圖鑑連結和鄰近收藏

#56 之後在同一瀏覽器先開啟[北門東側](https://ianlkl11234s.github.io/taiwan-diorama/web/?lon=121.5113132&lat=25.0477289&size=0.8&style=city&title=Nearby)，再從[北門圖鑑](https://ianlkl11234s.github.io/taiwan-diorama/landmarks/#chengen)開地圖，舊版會把先前的名稱和中心沿用到北門。實際建包讀回的經度為 121.5113132，應為 121.5112232，相差約 9.1 公尺。

- 對照所有卡片的標題、完整中心與 800 公尺方框。含「看 3D 對照」和僅「在地圖取景」的原連結。分享與再次進站沿用完整座標。只有通過另外一層模型審查才可進入對照。
- 圖鑑的最近地點名稱加上卡片 ID，避免覆寫四位小數相同的私人記錄。從其他連結開地圖時，圖鑑記錄只接受精確中心與尺寸。若指定標題，標題也要一致。一般地圖保留原先的鄰近匹配。
- 測試使用一次性的瀏覽器設定檔。先重現附近地點，再檢查同一四位小數名稱的既有縮圖和同座標不同名稱的地點。執行 `BASE=http://127.0.0.1:4386/ node scripts/verify/verify_gallery_center.mjs`。此腳本檢查建包和連結，模型與水面另由上方的實景測試處理。

### 核對正規化前的選區

一般地圖會調整大小或在多邊形失效時退回方形。從圖鑑啟動模型時，須先讀原網址，再檢查調整後的範圍與最終建包。原始網址需有唯一的中心、尺寸及核准代號，經緯度使用圖鑑完整數值。尺寸只接受 0.8 公里或 800 公尺（含 .8、0.80、800.0）。重複參數、錯誤單位、帶裁切參數、無效多邊形、0.7 公里或 0.81 公里都不會啟用模型。一般地圖仍按原規則顯示。

執行 `BASE=http://127.0.0.1:4386/ node scripts/verify/verify_landmark_requests.mjs`。共核對 230 組參數，包含 30 組允許及 200 組拒絕。另在瀏覽器隔離測試 11 組應用程式傳給 viewer 的實際網址。此項只驗網址，不用來認定模型載入成功。

## 直接從 Pages 驗收

[地標審查 #52](https://github.com/ianlkl11234s/taiwan-diorama/pull/52) · [建築 #53](https://github.com/ianlkl11234s/taiwan-diorama/pull/53) · [實景 #54](https://github.com/ianlkl11234s/taiwan-diorama/pull/54) · [放映室 #55](https://github.com/ianlkl11234s/taiwan-diorama/pull/55) · [發行 #56](https://github.com/ianlkl11234s/taiwan-diorama/pull/56) · main 15948a2 · [部署 53023728203](https://github.com/ianlkl11234s/taiwan-diorama/actions/runs/53023728203)

2027 年 1 月 1 日台灣時間 03:17–03:24，使用公開站的程式和圖鑑、雲端圖磚快取及實際 Worker。下表列出三次分別載入模型、原版和模型的底圖建物數。每次模型均只掛載一次，原版未載入新模型。三次原始建物、道路、水面資料與水面幾何位置陣列的指紋一致。鏡頭誤差小於 0.00001，時間與風格一致。

| 地標 | 模型 | 原版 | 再次開啟 | 三次太陽能板件數 |
| --- | ---: | ---: | ---: | ---: |
| 林百貨 | 2179 | 2180 | 2179 | 26 |
| 原臺南測候所 | 2158 | 2159 | 2158 | 48 |
| 國立臺灣博物館 | 973 | 974 | 973 | 147 |
| 十三行博物館 | 150 | 151 | 150 | 161 |
| 嘉義車站 | 687 | 688 | 687 | 114 |

[坪林](https://ianlkl11234s.github.io/taiwan-diorama/building-review/#f124/2)與[獅頭山](https://ianlkl11234s.github.io/taiwan-diorama/building-review/#f158/2)的三對圖片均為 960 × 720，手機與桌機尺寸皆可切換。[橋頭](https://ianlkl11234s.github.io/taiwan-diorama/building-review/live/#f126)的獨立 3D 展頁只替換核准的一處屋頂，切換前後頂點數 209104 和 209111。

### 北門回歸

[定位修正 #57](https://github.com/ianlkl11234s/taiwan-diorama/pull/57) · f6f5c6e · [發行 #58](https://github.com/ianlkl11234s/taiwan-diorama/pull/58) · main 9e25e68 · [部署 53024924074](https://github.com/ianlkl11234s/taiwan-diorama/actions/runs/53024924074)

台灣時間 03:26–03:28，公開站讀回 app-CfD3tYo3.js。實際 Worker 兩次均回傳「臺北府城北門」與 121.5112232、25.0477289，附近地點、同名鍵縮圖及同座標的自訂名稱仍可讀取。另從圖鑑切換原臺南測候所，底圖為 2158、2159、2158 棟，三次均為 48 片太陽能板。手機版可回到同張卡片。放映室四個時刻的跨裝置連結均通過。
