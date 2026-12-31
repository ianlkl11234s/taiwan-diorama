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
