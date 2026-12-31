# 一般建物與坡地複驗

## 2027-01-01 第二批

以 769d89c 的 Worker 與原始審查程式鎖版，重算 400 框共 231 框有坡度警示，已審 12 框。從剩下的 219 框依警示數選取下 12 框，完成後待審 207 框。這是品質檢查進度，沒有更動正式 400 框精修表。五處地標由 C 維護，保護清單為總統府、中正紀念堂、臺北大巨蛋、桃園巨蛋、國父紀念館。此批只處理一般建物。

- [逐框判讀和指紋](hills-2.jsonl) 與 [統計](hills-2.json)。檢查 8,335 筆、延長 51 個不同來源 ID 的牆底，另保留 51 筆。恢復 3,884 個既有 RTIN 頂點。相對同一高程包的 15,536 個額外樣點平均絕對差由 0.450 降到 0.280 m，沒有樣點退步。未更改 DTM 或推論真實地基高度。
- 看完 WebGL 99 對主拍和 13 對補拍，合計 224 張。萬芳醫院站 748 原牆底與坡面最大間距 1.614 m。景美站 925 補拍前後仍無像素差異，609、972 受鄰牆遮擋，指南宮 191 被樹遮住。保留幾何診斷，不能把不可見的細微下延當作肉眼確認。主拍三角形總量 165,829,856 → 166,082,364，繪製 12,583 次不變。中遠景的整體構圖穩定。
- [來源複核](hills-2-checks.jsonl)。重讀 v7 相鄰圖磚，四筆接縫都有兩份相同的全域座標輪廓，沒有證據需要重拼。60 筆門牌和 56 筆細高疑點共 78 個 ID。萬芳醫院站 14055130012841 在來源為 26 層、83.2 m，80 m 內另有 26 棟面積大於 15 m² 的鄰房，中間順位高度 12.8 m。缺樓層及落點獨立證據，保留原高。58 筆重疊、18 筆道路和 12 筆間距警示未做拆除或重排。

## 重跑與續批

從 repo 根目錄使用 [原始環境](README.md#開始使用)。需要完整 Git 歷史的 769d89c 以及相同版本的資料。pinned.py 在 work/ 以 git archive 展開基底、共享本機圖磚與工作成果，保留新版 web/。已有該版 lab 時加 --running。初次執行需用 pinned.py audit --all --resume 取得稽核快取。

```sh
B=scripts/building-evidence/release
NEXT=$(python "$B/batch.py")
python "$B/pinned.py" relief --frames "$NEXT" --jobs 2 --resume
python "$B/batch.py" --sheets
node "$B/recheck.mjs" "$NEXT" > work/evidence/recheck.json
```

逐對看 work/evidence/relief/框號/compare-*.jpg。遮擋時以同一 lab 執行 `python "$B/pinned.py" detail f173,925,972`，再打開 work/evidence/wall-review/ 的補拍。用本批順序建立框號對人工觀察的 JSON，執行 `python "$B/batch.py" --batch 3 --record work/evidence/notes.json`。批號不可重用，重拍需作廢舊審查。舊版 relief-priority.csv 為基底，續批僅扣除有版本、審圖記錄的框。圖磚或正式生成器不同時另行回歸。

## 整合界線

所有坡面和牆底試作、6 筆鄰棟試切、1 筆保留案、未核實門牌、地標和既有風格實驗均不在一般建築核准清單中。網站仍依 [原始授權](SOURCES.md) 限非商業。不得上傳原始資料或將模型示意宣稱為測量。
