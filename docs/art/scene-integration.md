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
