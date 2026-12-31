# 屋頂的邊界

## 交給整合者

在 repo 根目錄執行下列指令。只會產生本機檔案，不會發佈網站。

```sh
npm run build
node scripts/building-evidence/release/live/build.mjs --dist
python scripts/building-evidence/release/page.py
```

第一步產生靜態展頁，含原本四處坡地、六處屋頂，每處三個鏡位各兩張。保留 dev 的松山站和草悟道兩個地圖連結。第二步為選用，在 dist/building-review/live/ 另建一份約 43 MiB 的網頁程式和非同步載入資產，只在成功後顯示桌機版連結。重建主站會清掉附加檔案，須依序重跑。第三步由本機 HTTP 逐張操作圖集，檢查 1366、390、320 像素視窗與一種觸控手機設定。

- 從 `/building-review/#f126/2` 拉動分隔線，對照橋頭增建角落伸出的尖片。照片是同一個 WebGL 場景的兩次實際繪製，沒有外部航照底圖。
- 由展頁進入 `/building-review/live/#f126`，選邊緣鏡位、旋轉、連續切換，再試二水的上一棟與下一棟。更換地點會重載以釋放舊場景。一般手機停留在照片對照頁。
- 程式只帶 [指定六框](../../scripts/building-evidence/release/live/sites.json) 的 17 筆核准屋頂，均已包含在原有的 429 筆內。展示新豐、二水、羅東、橋頭、金城及桃園。面積為該鏡位主角的程序化增建減少量，切換則變更同框所有核准項。地名標示附近街區。
- 地圖及主 viewer 檔案未修改。獨立 Vite 建置在記憶體中沿用 dev 51e8003 的核准驗證，延後套用，收齊後才提供按鈕。若來源物件、輪廓、附屬水塔、保護區或生成結果不符，該框無法開放。無參數另建 work/evidence/live/release/，不改 dist。不得將實驗中的牆底和道路候選加入核准清單。

## 重拍及回歸

依 [安裝說明](README.md) 準備圖磚、地形和瀏覽器。若本地沒有 4379 lab，先啟動專案圖磚服務。跑鎖版地形批次時保留該 lab 的既有建置。

```sh
# 第一個終端機，有同版 lab 可跳過
node scripts/building-evidence/lab.mjs
```

```sh
L=scripts/building-evidence/release/live
node "$L/build.mjs" --local
python "$L/capture.py" --resume
# 已按上節建置 dist 時再測跨頁、拖曳和三次切換
python "$L/smoke.py"
python -m unittest discover -s tests/building-evidence -p test_live.py
```

capture.py 可加框號清單。檢視 work/evidence/live/review/ 各框的 page.png 和 block、roof、edge 成對 WebP。檢查是否移錯主棟、浪板殘留、水塔懸空、街道遮擋或天空穿透，並檢查遠景是否有足夠像素支持觀察。每框重新核對三則判讀。只有人員確認後才執行 `python "$L/publish.py" work/evidence/notes.json` 更新 repo 展頁與 [審圖紀錄](live-roofs.json)。筆記是以框號為鍵、依上述鏡位排序的三字串陣列。無需上傳圖磚或外部來源照片。重新建站並檢查每一批。街區照片只對六棟代表目標各拍三組，另外十一棟可在互動場景中選取。

## 幾何和限制

基準使用 city、seed 20261211、time 0.37、關閉景深與交通。兩版共用同一個 Worker 結果、地形、道路、材質與鏡位。校正模型只換增建多邊形，逐棟核對全框 roofZ。切換會重建既有近景街屋實例，避免浪板殘留。控制器原本休眠後仍有拖曳慣性，切換會使鏡頭繼續移動。僅在此處關閉慣性。驗收會比對按下前後的相機陣列，另檢查後續畫面偏移小於 0.001 m。

Cloud Chromium 直接讀外網圖磚遇到 ERR_CERT_AUTHORITY_INVALID。系統端測試 PMTiles 及 DEM 各一個網址回應 200，不等於瀏覽器端到端成功。保留 TLS 驗證，使用相同專案圖磚快取。smoke.py 以 dist 的介面與 viewer 配合本機 Worker，也會遇到選用交通及街景圖層未下載。交付後仍需在可正常連線的桌機複核外網、實體 GPU、長時間反覆切換及主站容量。手機版沒有保證 WebGL 效能。授權與非商業限制見 [來源](SOURCES.md)。
