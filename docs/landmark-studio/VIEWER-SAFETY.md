# #51 後的 viewer 接入檢查

測試基準為 dev 3edf31d，與 main 6735d96 的 web 目錄一致。沿用隔離預覽的記憶體補丁。本批只提供白名單及測試，沒有改寫正式 viewer、首頁、圖鑑、資料包或生成器。

## 給 A 的最小範圍

[六筆白名單](viewer-allowlist.json) 限單一地標、固定中心、800 m 方框、無裁切、瀏覽器 Worker、種子 20261211、v7 建物。以當次原始 Worker 輸入檢查，拒絕以名稱、附近座標、圖鑑網址、陣列索引或半徑單獨授權。五位小數的分享連結或快取可能改變中心，未完全吻合請保留原場景。

|ID|地標|唯一底圖建物 ID|輪廓交並比|替換時一併移除|
|---|---|---:|---:|---|
|ntm|國立臺灣博物館|14051033054029|99.71%|基座內及附近 5 棵樹|
|shihsan|十三行博物館|14046936016792|99.84%|無|
|fragrant|香山車站|14022365028040|99.36%|同棟水塔 1 座|
|chiayi|嘉義車站|14001901027490|99.52%|無|
|hayashi|林百貨|13989619046450|99.62%|同棟水塔 1 座|
|weather|原臺南測候所|13989619049584|99.43%|同棟水塔 1 座|

1. 預設沿用原來的載入決策。若有明確啟用且只有一個白名單 ID，先核對原始資料與檔內證據。測試用 [contract.mjs](../../tests/landmark-studio/activation/contract.mjs) 是驗收規格，正式入口不用引用 tests。evidence 是依序將站點、基面、海面、高程描述、原始 DEM 的 base64、所有建物、附屬物、面水、道路和海域序列化後的 SHA-256。用途是偵測輸入變化。資料變動時重新驗收。
2. 在 viewer 完成既有地標補配及 dropBuried 後，確認只命中白名單所列 ID、來源、名稱及完整 rings。座標為此取景框的東、北公尺，與 sites.json 的東、南方向不同。既有 lm、同 ID、重複輪廓、未核准附建物、其他地標計畫或未知項目都應退出。拒絕時走原有計畫，不要關掉原有模型。隔離用的 studio=all 及 9×9 取樣比例只能用於研究，不能單獨作正式替換依據。
3. 只在目標模型及材質整批建立成功後替換唯一核對過的建物，沿用既有 replaceFootprints 的父子及水塔索引重排。禁止依框清場。若選取、匯入、建立或驗證失敗，保留原來的資料及模型。關閉開關後從未修改的 Worker 包重建，不要在已替換的陣列上再切換。
4. 不要開放任意 studio 參數給正式站。原 [integration.patch](integration.patch) 為研究用，沒有執行上述限制。這六筆只代表本版接入可測，沒有確認立面尺寸或發布狀態。

## 最小重跑

在乾淨 checkout 根目錄依 [交接](HANDOFF.md) 安裝依賴，先執行 `node scripts/landmark-studio/preview.mjs`。另開終端執行以下命令。第一行在已有同版資料包時可略過。

```sh
python scripts/landmark-studio/pack.py ntm shihsan fragrant chiayi hayashi weather
node tests/landmark-studio/activation/check.mjs
python tests/landmark-studio/activation/run.py --quick
```

離線檢查驗證完整底圖、唯一命中、未知 ID、碰撞、缺圖資、位置及比例漂移、停用和受保護建物。快速版在實際瀏覽器比較原版、單棟、關閉後的新頁面，再攔截一次臺博館模組請求使其失敗，檢查例外前後樓房、附屬物、道路、水面及地形。這是隔離實測，未替 A 的正式開關做驗收。

## 其餘 19 座保留原場景

下表逐棟列出至少一項暫緩原因。原版基底檢查只看接近地面的三角形。本輪另外把模型所有三角形投影到水平面，檢查上層、出簷和附屬物。投影重疊須另查垂直淨空，不能直接推論有立體穿插。以整棟投影對照底圖，車道按半路寬緩衝，鄰棟忽略 0.01 m² 以下碎片，道路及高架忽略 0.001 m² 以下碎片。地面步道、行人道、自行車道、階梯及田間小徑不作車道。重疊面積為各物件分別計算，路口可能重複。

|ID|暫緩原因|
|---|---|
|chengen|底圖建物沒有 pn 名稱。即使輪廓接近，仍缺具名主體核對。|
|theatre|上層投影碰到三段服務道路。中正紀念堂仍由原模型呈現。|
|concert|投影與服務道路及水面約 25.33 m² 相交，待查出簷與水岸。|
|palace|投影與鄰棟約 31.32 m²、池面約 101.64 m² 及服務道路相交。|
|sandiao|v7 沒有可唯一替換的塔身，估計範圍與鄰棟有少量相交。|
|baisha|底圖沒有 pn，且需驗證夜間光束與海岸圖層。|
|rinan|三個建物 ID，投影與服務道路相交約 2.13 m²。|
|asia|底圖 pn 為亞洲大學，無法僅依名稱確認館舍。|
|cien|底圖沒有 pn。既有報告的臺座內含率僅 69.8%。|
|jiji|主屋帶 roof_add 子物件，改用另一批次驗證多物件關聯。|
|confucius|同址有孔廟、大成殿兩個具名物件。輪廓聯集與底圖的交並比 72.43%。|
|pine|須同時移除兩個不同建物 ID，其中一棟無名。|
|eluanbi|底圖無 pn，距既有燈塔點位約 146 m，接近光束匹配上限。|
|makung|帶 roof_add 子物件，另有離島樹冠資料缺口。|
|taichung|既有專屬站屋，須保留。新作上層投影與鄰棟有交集。|
|beimen|既有北門驛，另含屋頂附建。|
|gate|既有迎曦門，與新竹站同框時維持兩個相異 ID。|
|redhouse|既有西門紅樓，預覽上層與鄰棟有約 0.13 m² 投影交集。|
|hsinchu|既有新竹車站。與迎曦門同框時不能重複註冊。|

## 完整回歸方法

使用同一個隔離伺服器。下列命令會產生實際 Worker 包、建物與地面測試、整棟投影以及 WebGL 畫面。可用 --port 改測試埠。只對同版資料續跑時才使用 capture.py --resume。

```sh
python scripts/landmark-studio/pack.py
python scripts/landmark-studio/audit.py work/landmark-studio/packs
node tests/landmark-studio/activation/check.mjs
python tests/landmark-studio/activation/run.py
python tests/landmark-studio/activation/projection.py work/landmark-studio/packs >work/landmark-studio/shell.json
python scripts/landmark-studio/capture.py --cache work/landmark-studio/packs --sources --output work/landmark-studio/viewer51 --phase after
python scripts/landmark-studio/capture.py --cache work/landmark-studio/packs --sources --output work/landmark-studio/viewer51 --phase before ntm shihsan fragrant chiayi hayashi weather
python tests/landmark-studio/activation/verify.py
```

## #51 測試範圍

- 25 個同版 800 m 街區分別在原路徑和指定單一 ID 下執行 planPlaces、preparePlaces、grade、mount、dispose。檢查預期排除、實際載入模組、群組唯一性、鄰棟屋頂及水塔索引、道路和高架輸入、水位格網與受保護建物輪廓頂點的地面標高。這層測試使用實際 adapter 和 512 格表面，沒有重建所有 viewer 後處理。
- 另用 #51 Worker 重新生成六處白名單，與原包比對，只有建置耗時不同。核對六筆完整場景及 342 組拒絕條件，另測同輪廓不同 ID、空命中及新增附建物。這些拒絕規則只在測試中執行。
- 七個保護點均使用新 Worker 包，逐一以未知 ID 檢查原標記及地面。總統府 presidential、中正紀念堂 cks、臺北大巨蛋 dome、國父紀念館 swept_roof、桃園巨蛋 tent、臺南美術館一館 tnam1 及二館 tnam2 均保留。臺博館同框的總統府、林百貨與測候所同框的南美館也核對了替換前後的標記與地面。
- 只允許測過的原始街區。地形倍率、其他中心、任意裁切、夜間燈光、海岸及其他版本不從這批推廣。未修改任何正式開關。

## 實際畫面與接入限制

本次在 480×360 的 Chromium WebGL 隔離預覽核對 137 張圖。25 座各拍 A 至 E 五個視角，核對啟用群組、基面高度、Mesh 及三角形數。臺博館、開臺澎湖天后宮和臺中舊站另拍白模及玉色各一張。白名單六處另以同一個 A 視角拍原場景。全部通過 verify.py。下表為 A 視角的整景數字，繪製呼叫受遮擋影響，不能當作硬體幀率。

|ID|底圖建物數|繪製呼叫|屋頂設備數 units|其他統計差異|
|---|---:|---:|---:|---|
|ntm|974→973|48→53|741→783|無|
|shihsan|151→150|48→54|451→447|街區立面 58→57|
|fragrant|677→676|69→73|176→193|無|
|chiayi|688→687|56→60|661→651|建築細節 7→6，略過 28→29|
|hayashi|2180→2179|44→49|空調等設備數不變|路邊機車 459→452|
|weather|2159→2158|39→44|783→787|無|

- 一棟替換仍會改變裝飾。web/rooftops.js 使用建物陣列索引作種子，移除一棟會改變後續屋頂配件與太陽能板，例如林百貨街區的板件 14→62。verify.py 會列出屋頂統計變化，其他 transit 計數僅接受上表逐項列出的差異。道路、水面輸入及既有模型保護另由 run.py 驗證。要求周邊裝飾完全固定時，六處均先停用。
- 白名單只適用於固定取景的原色展示。六座底圖主體都帶 poi。正式 viewer 在替換後才以建物陣列建立 BuildingPicker 及類別統計，該棟的選取與統計可能消失。原始 pois 內有五處同名點，林百貨沒有同名點，不能假設能靠插針還原。嘉義站的建築細節計數也不等於站點數。未驗證 POI 分色、插針、我家選取、動態換景或任意分享網址。這些操作請從原包重建原場景，等 A 驗證互動後再擴大範圍。
- 快速驗收寫入 activation-quick.json，與完整的 activation.json 分開。重跑時如計數不同，先核對版本、視角和裝置設定，再判讀新畫面。
