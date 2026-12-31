# 建築接入與光景短片

## 地圖上的屋頂

從「建築對照」頁底部兩條地圖連結開啟松山站和草悟道。只在完整、未裁切、1.4 公里正方形的瀏覽器地景包動態讀取核准表，經緯度必須精確匹配審查框。改動不會回寫到原始包。主地圖網址加上 `&approvedRoofs=0` 即可切回原版。舊文件中的 approved-roofs.patch 是獨立測試的歷史補丁，不需要再套用。

核准清單依 #36 的資料和 #41 的交叉檢查，一共 188 框、429 筆程序化附屬屋頂。逐框檢查所有相依幾何、母棟、水塔、保護範圍與指紋，任何一筆未通過就整框沿用原模型。七筆有衝突的評估紀錄不在清單裡。牆腳補齊與坡面試作仍然只在建築展示頁看得到。以上調整均屬模型推演。

本機打包後由檢視器載入實際圖磚，分別擷取有無修正的兩版。松山站 1 筆、草悟道 7 筆符合預期，兩版的原始建物陣列、地形頂點、水面頂點與水體來源資料相同。這兩個場景是瀏覽器實測範圍。188 框是建包程式的比對範圍。圖磚更新後有可能不再匹配。舊地標工作室的候選模型不透過此機制掛載。

## 可重跑驗收

在專案根目錄執行。BASE、SKY_URL 的結尾都要保留斜線。Playwright 測試採 Chromium，瀏覽器圖資請求可使用 scripts/art/cloud.mjs 的分段快取。設 DIRECT_TILES=1 可直接向資料源請求。

```sh
node scripts/verify/verify_inland_water.mjs
node scripts/verify/verify_scene_profile.mjs
node --test tests/building-evidence/*.test.mjs
python3 -m unittest discover -s tests/building-evidence
export BASE=https://ianlkl11234s.github.io/taiwan-diorama/
export SKY_URL=${BASE}art/sky/
node scripts/verify/verify_approved_roofs.mjs f001 f064
node scripts/verify/verify_sky_films.mjs
node scripts/verify/verify_skylight.mjs
node scripts/verify/verify_screening.mjs
```

## 光景發行版

五支影片以和互動版相同的程式離線輸出，各 384 格、1280 × 720、24 fps、16 秒、H.264，無音軌。五片合計 25,250,092 bytes。影片逐格解碼通過，另在停用 WebGL 的 390 像素觸控模擬環境逐片播放、跳到 11.5 秒並測試 1000 bytes 的範圍請求，再返回劇照。影片與互動版各自保有時間軸。

## #43 發布回讀

[PR #43](https://github.com/ianlkl11234s/taiwan-diorama/pull/43) · main baf44e4 · [Pages 53015885913](https://github.com/ianlkl11234s/taiwan-diorama/actions/runs/53015885913) 成功。2027-01-01 02:21–02:24 臺灣時間，公開站的光景首頁、手機入口腳本和建築對照頁逐位元比對通過。

- [五景](https://ianlkl11234s.github.io/taiwan-diorama/art/sky/)的影片各完整下載，均與發行檔一致。Chromium 模擬停用 WebGL 的手機，五片依序正常解碼、定位和切回劇照，所有影片區間讀取皆成功。互動版五景的時間軸、畫面差與存圖通過。三入口、台南三片、五個舊展間及圖鑑、建築對照通過。
- 公開站載入[松山站](https://ianlkl11234s.github.io/taiwan-diorama/web/?lon=121.578968&lat=25.046665&size=1.4&style=city)的 viewer 讀回 f001、1 筆修整。[草悟道](https://ianlkl11234s.github.io/taiwan-diorama/web/?lon=120.66385&lat=24.151229999999998&size=1.4&style=city)讀回 f064、7 筆修整。每一處再將相同資料包交給關閉修整的 viewer，核對實際變動的母棟與清單相符，原始包、地形及水面資料都一致。這次公開驗證使用雲端圖磚快取，沒有測試每個外部圖資供應站的即時可用性。

## 25 座圖鑑與六處可旋轉的街區

#48 只發布視覺審查通過的 25 組圖片，不把模型補丁直接帶進主地圖。#49 新增六處屋頂的原始與校正模型，街區仍使用主地圖的建包程式。六框分別為新豐 3 筆、二水 6 筆、羅東 4 筆、橋頭 1 筆、金城 1 筆、桃園 2 筆。這 17 筆都在先前核對的 429 筆清單中。牆腳、道路和地形試作沒有接入。

Pages 建置時額外產生約 43 MiB 的獨立 viewer，建置成功後才在建築觀察誌顯示連結。該頁不會預先下載整個 viewer。手機可直接看十處街區的六十張圖。桌機可從屋頂章節進入 3D 場景，比較前後兩版。若資料不再符合對應記錄，場景會停止切換。

本機檢查六框的顯示、逐棟切換、鏡頭與水面物件、回到相同街區。另核對三種螢幕寬度、觸控入口及圖鑑全部 75 張圖，測試搜尋後沿連結跳到不同城市的地標。公開站驗收可改 BASE，網址保留結尾斜線。直接向圖資站請求可加 DIRECT_TILES=1。

```sh
npm run build
node scripts/building-evidence/release/live/build.mjs --dist
npm run preview -- --host 127.0.0.1 --port 4386
# 在另一終端執行
export BASE=http://127.0.0.1:4386/
node scripts/verify/verify_roof_exhibit.mjs
node scripts/verify/verify_screening.mjs
python3 tests/landmark-studio/gallery.py "${BASE%/}"
python3 scripts/building-evidence/release/page.py
```

## #51 公開驗收

[圖鑑 #48](https://github.com/ianlkl11234s/taiwan-diorama/pull/48)、[建築 #49](https://github.com/ianlkl11234s/taiwan-diorama/pull/49)、[整合 #50](https://github.com/ianlkl11234s/taiwan-diorama/pull/50) 由 [#51](https://github.com/ianlkl11234s/taiwan-diorama/pull/51) 進入 main 6735d96。[Pages 53019281424](https://github.com/ianlkl11234s/taiwan-diorama/actions/runs/53019281424) 建置、獨立屋頂展示與發布成功。

2027-01-01 02:45–02:46 台灣時間，公開站[圖鑑](https://ianlkl11234s.github.io/taiwan-diorama/landmarks/)及[建築觀察誌](https://ianlkl11234s.github.io/taiwan-diorama/building-review/)的資料與程式比對成功。390 與 1280 像素入口皆正確。手機圖鑑有 25 個展項，搜尋白沙岬、滑桿對照、切到[臺中舊站](https://ianlkl11234s.github.io/taiwan-diorama/landmarks/#taichung)通過。台南影片互切都維持 33.1697 秒，區間讀取皆為 HTTP 206，另通過 32 筆連結與圖像檢查。

從公開展頁打開[橋頭](https://ianlkl11234s.github.io/taiwan-diorama/building-review/live/#f126)與[二水](https://ianlkl11234s.github.io/taiwan-diorama/building-review/live/#f217)，分別核對 1 與 6 處。原始、校正、原始三次切換相機一致，地形和水面物件保留，二水可換棟，兩處皆能回原展頁。實景測試使用雲端圖磚快取。六處均在本機檢查，公開抽驗為上述兩處。
