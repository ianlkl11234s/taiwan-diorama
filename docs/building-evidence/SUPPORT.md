# 第二輪，檢查有設備的加蓋

本頁保留原第二輪 6 筆完整場景的結果。其餘 430 筆已另做 [逐框建物層 WebGL 驗收與再收邊](COHORT.md)。新清單取代原預選數，切勿將兩次測試相加當作新的實測建物。

2026-12-31，延續 [第一輪](README.md)。只使用同一批專案資料與程式生成的幾何。輪廓基底可能是官方、開放圖資或估算，本輪的頂樓房間和設備**全部是程序推估**。本次沒有新增實測樓高或航照判讀。沿用 [來源限制與署名](SOURCES.md)，影像與圖磚未提交。下列數目不能解讀成現地違建數量。

|檢查階段|結果|
|---|---|
|第一輪的 399 個完整框|2,219 筆程序加蓋超界，其中已裁切 1,390 筆。另恢復 tc114 內環 10 筆。f376 仍是局部檢查|
|第二輪的 232 框|重新抽取剩餘 829 筆，217 框、22 縣市共 669 個不同母棟 ID 符合條件。475 個圓形與 194 個方形底座位置均不變|
|兩輪聯合回放|297 框含第一輪候選或第二輪待判。重建 Worker 全包，以原始索引執行 1,400 + 669 筆。兩批的母棟 ID 無交集。2,069 筆同類同索引殘留 0，沒有新增第一輪可自動套用項。仍見 160 筆超界|
|校園與既有編修衝突檢查|217 框中有 67 框會載入 campuses 資料。65 筆母棟被替換，必須排除。另 124 筆只改母棟 tint，480 筆未變。只做子棟輪廓校正，不改色碼。604 筆進入道路篩選|
|完整包道路退縮預檢|重跑 217 框，除原先 65 筆被替換，另 168 筆母棟輪廓變化。剩 189 框、436 筆進入 viewer 複核清單。6 筆成功的實際畫面與 2 筆負例均吻合預檢結果|

程序屋面投影面積共減少約 1,270.19 m²。分框詳見 [第二輪進度](support-progress.jsonl)、[篩選紀錄](screened-progress.jsonl) 和 [兩輪統計](support-results.json)，以 frame 連到 [既有進度](progress.jsonl) 的座標、批次和資料版本。fit 是原包可重算筆數。不能直接填入實際採用數。正式圖磚、主程式、手工地標、材質、光影及原 400 框待辦狀態維持原樣。

## 判定與整合

1. 第一輪以設備或上層的宿主索引保護加蓋。第二輪限第一輪尚未校正的 roof_add。檢查母棟 ID、樓高、原環、上層、設備和保護標記。沿用 trimAddition，超界大於 0.25 m²，單片交集，保留至少 65% 和 8 m²。再次求差，裁切後不得超出任一原環，面積誤差容許 0.000001 m²。
2. web/geometry.js 用十邊柱或旋轉方柱。以外接圓涵蓋完整底座，方形半邊長乘 √2。檢查所有設備的中心在內部、原環與新環到所有邊的最短距離均至少 max(1.2 m, 外接半徑 + 0.05 m)。1.2 m 來自生成器選點，另留 5 cm 作保守容差。這些是程式門檻，不是法規。原始與裁切幾何都用 buildingGeometry 驗證有限頂點和屋面高度，測試平地只隔離高度關係。
3. 模型原包回放用 support/fit.js 的 replaySupported。傳入新建包、本框 edits 檔、執行時獨立計算的 data、generator、quality、support 四個版本。重新推導每一筆，任一不符整批拒絕。使用第一輪時先呼叫 review/replay.js 的 replay，再回放此批。此步用於 QA，不能直接繞過手工編修改寫模型。
4. support/campus.mjs 只取母棟、加蓋、設備依賴，用專案 loadCampuses、settleCampus、applyHouses 檢查覆寫。這是縮小到依賴物件的衝突篩選，沒有執行道路退縮、地標、低屋頂及完整場景。
5. 真正試接見 [隔離 viewer](../../scripts/building-evidence/support/viewer.mjs)。在 viewer 複製包之後、任何替換之前用 link(pack,bundle,current) 取得檢查函式。待校園、聚落、道路、街屋、低屋面和第一輪規則完成後，在 buildingGeometry 前傳入當下的 scene 和保留區判定。只接收原物件仍存活、母子掛接相同且所有環、設備、來源和高度再次相符者。即使新物件 ID 相同也不接受。僅更新回傳索引的子棟 rings。畫面切換需從未改動的新包重算。這項試接獨立於原 integration.patch。

## 可重跑命令

從 repo 根目錄，依 README 安裝。已有同版完整結果會沿用，不必移動原檔。

```bash
python scripts/building-evidence/run.py --all --resume
S=scripts/building-evidence/support
python "$S/extract.py"
node "$S/summary.mjs"
node "$S/campus.mjs"
python "$S/verify.py" --jobs 2
python "$S/streets.py" --jobs 2
```

輸出均在 work/evidence/support/。raw 只儲存相關物件，index.json 是工作清單。summary.json 統計理由。decisions.jsonl 包含框名、座標、來源版本、原 ID、面積和處理理由。edits 及 overlays.jsonl 儲存候選，campus.jsonl 記錄第二次篩選，verified.json 是聯合回放結果。中斷後重跑同一命令。抽取比對原框 checkpoint、issues 與程式雜湊，回放以重新打包的程式、框、編修資料與版本為鍵。先前曾有一個 Worker 讀磚失敗，246 個成功框保留，另 51 框重跑均通過。

### 道路退縮與整包衝突

streets.py 重建本輪有候選的完整 Worker 包。重跑校園判讀，再按專案 fitRoads 和 clearStreets 處理原路網與母棟，逐筆檢查存活物件、母棟環、加蓋環、設備和守衛。山城框整框轉人工，不推斷聚落替換。這一步用 HeightGrid.bicubic 取原高程近似坡度，與正式 viewer 的最終表面取樣可能有差，尚未處理完整地標、低屋頂和道路以外的保留區。每框都需要最後的 link 驗證。輸出 streets.jsonl，和 campus.jsonl 以框、索引、母棟 ID 交叉核對。僅保留前後一致的項目在 screened.jsonl，供下一輪選框，不准自動匯入正式資料。

## 未自動裁切的 160 筆

- 98 筆輪廓問題含交集分裂 92、無交集 1、原加蓋有洞 4、交集有洞 1。優先人工查 f256 東大門夜市 14055142013524、f068 臺中國家歌劇院附近 14010084083686、f373 大肚磺溪書院附近 14005988012090。框名代表地區，不表示是地標本體。不可擅取最大碎片。
- 42 筆原來的底座淨距不足，15 筆裁切後不足。優先核實底座位置，保留現有物件和索引。
- 5 筆會損失過大面積或剩餘量體太小。例 f182 高鐵彰化站周邊 14005992012607。回查原始輪廓和設備，不移動、不刪除。

## 瀏覽器實際驗收

```bash
S=scripts/building-evidence/support
python "$S/visual.py" f005:4205 f023:2862 f292:1766 f217:1245 f359:1927 f009:1988
python "$S/profile.py" f009:1988
python "$S/report_review.py" --results
# 實際審閱六組 sheet.jpg 與 PNG，核對 checkpoint 和 capture，更新 support-review.json
# 核准後把 work/evidence/support/results.json 保存為 docs/building-evidence/support-results.json
# 同時將 work/evidence/support/screened-progress.jsonl 保存為 docs/building-evidence/screened-progress.jsonl
python "$S/report_review.py" --package
```

同一框為 1,400 m，位置見各 checkpoint 和既有 progress.jsonl。攝影機改瞄準該筆設備與屋面高度，近俯視 172°/74°/64 m、街廓 145°/45°/165 m、遠景 145°/32°/820 m。距離為控制輸入，最終向量在 perf.json。這次 Before 是上一輪的 After。右側只動當筆程序屋面。使用相同 Chromium、Mesa llvmpipe、city、eco、時間 0.37、無景深、seed 20261211，兩版檢查相機、母棟、頂點環、設備和 remap 後索引。

- [人工審閱](support-review.json) 共六組 36 張。科工館周邊為第一組，另選龍潭、南投藍田書院、二水、朴子東石郡役所、旗山周邊檢查泛化。這些點未寫進生成規則。近看主要是內凹處越界縮回，45° 有些被前景遮住，遠景沒有可見街廓重排。龍潭與朴子等框中木座可見，南投近照未完整包含兩翼。f217 及 f359 外部農業等附屬圖層 TLS 失敗，未解封或另抓，兩版都有此限制。
- 第一版實驗直接使用原始索引的測試在 f005 找不到母棟。改為核對物件身分後，4205 成功對到 1199。f011:2955、f264:566 的母棟輪廓已改，重測仍拒絕，沒有截圖也不計通過。此兩筆可分開執行 visual.py 作負例，預期非零退出且訊息含 changed base。
- f009 初次在另一棟程序坡頂的多邊形交集拋出 Unable to complete output ring。第二輪 viewer 現只針對這個錯誤取消整個選配坡頂並留原屋頂。前後相同位置各有一次回退，詳見 pitchSkips。這不會讓幾何校正跳過查驗。前五組攝於 6846477 的 viewer，旗山為修復版重拍。報表只容許已審的舊 checkpoint 和原圖成組保留，舊畫面不能算新版的回歸。
- 完整原圖位於 work/evidence/support/visual/框號-索引/。打包後開 work/evidence/support/index.html 或解壓 work/evidence/support.zip。檔案僅供本次內部模型核對。更換資料或重拍需逐張重看，更新人工作業紀錄與指紋後才能出包。

### 效能

六組的建物頂點總計 1,175,772 → 1,175,807，建物 buffer 73,241,868 → 73,244,043 bytes。兩版各 18 個視角合計 draw calls 同為 1,711，三角面 18,731,161 → 18,731,206。估計 GPU 中位數同為 52.05 MB。載入中位 19.69 → 17.89 秒，含同步讀回的單幀中位 493.6 → 612.9 ms，JS heap 中位 102.6 → 152.6 MB。先拍左側後拍右側，舊 iframe、快取、GC 及同機並行工作會影響時間與 heap。這輪量測有變慢和記憶體升高，不能據此認定長期效能變化。若要啟用，先在獨立 context 交錯、多幀及目標硬體重測。

另以旗山 f009:1988 固定 45° 做獨立複測，依 After、Before、Before、After 各開新 context，每次量五幀並請求 GC。兩組各 10 幀的時間中位數為 Before 634.3 ms、After 672.8 ms，記憶體中位數為 79.05 → 79.18 MiB，每次 89 draw calls。這個案例沒有重現同頁輪替的約 50 MB 差距。四次各自的幀時間中位數依實際執行順序為 996.3、990.5、458.1、373.0 ms，前兩次與全框道路檢查並行，不能把速度差異單獨歸因於校正。見壓縮包內 profile.json。
