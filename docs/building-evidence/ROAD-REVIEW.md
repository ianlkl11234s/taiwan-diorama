# 坡地牆腳與道路交集複核

## 初始 90 筆

[來源暫緩清單](wall-road-hold.jsonl) 的第 2 至 6 批有 17 框、90 棟，共 100 組建物和道路的配對。重算圖磚交集長度到公分，逐筆與舊檔相同。來源按建物分為穿越 76、端點在內 8、不同類型並存 4、多段 1、貼邊 1。100 組中 87 組為服務道路，11 組住宅道路，另有 unclassified 與 tertiary 各一組。同框與道路 ID 歸為 58 組，其中 14 組涉及多棟。

第二次檢查重新啟動實際建包器，取得建物和簡化後的道路。兩邊共享原始資料，不能當作兩個獨立測繪來源。90 棟均仍有平面交集，89 棟分類相符。東豐 1373 在原始圖磚是端點，在建包後為穿越。兩次長度各 6.76、6.83 m。從兩張平面圖可見端點極接近牆界，不能證明道路在現實中穿過建物。

再檢查同批全部 383 筆牆腳，另外攔下竹東 939、1234、3012。這三筆只在建包後出現，室內側線段分別長 0.12、0.08、0.03 m。這種尺度可能受座標取位或道路簡化影響。剩餘 290 棟未命中本項檢查，仍維持實驗狀態。已打開五張圖板的 93 對平面圖及退回後竹東、東豐 20 對 WebGL 圖。三處新增疑點的牆底維持原值且同鏡位像素一致。沒有改建物、道路或正式場景。

## 判讀與限制

- [逐棟紀錄](road-review.jsonl) 以 frame、原始建物 id 及框內索引 bid 連回各批 hills-N.jsonl。at 是檢查牆腳的經緯度，並非交點。臺灣建物 v7 為 2026-12-24 版，個別建物日期未知。道路日期取 Worker 的 OSM PBF 欄位 2026-06-22。來源與授權見 [SOURCES.md](SOURCES.md)。
- 逐段求與輪廓內外環的交點，只累加落在內部的開區間。排除已標明的非地面道路。貼牆共線、相切與庭院不算。延續原清單的圖磚規則，長度取至公分後須大於 0.01 m。跨磚複本保留同一道路 ID 觀察到最長的單一圖形配對，不能當成跨磚總長。建包後對任何正交集保守暫緩。建包器未保留道路來源 ID，只比較同棟類型，不能認定是同一條路。
- 每一內部區間以最多 10 cm 間隔取到最近邊界的距離。因距離變化不大於沿線位移，最大樣點值加一半取樣間隔可界定上限。全部上限不超過 25 cm 記為 edge。若只有上限超過門檻則為 borderline。這是排查尺度，沒有宣稱定位精度。例子是大湖 320，沿邊交集長 2.44 m，取樣最大深度僅約 1 cm。
- 其餘依穿入的區間及端點數分成 crossing、endpoint、inside、multiple。同棟有不同深入類型則為 mixed。判斷以圖磚或生成後的折線端點為準，未判斷實際道路盡頭。confirmed 僅指兩套模型各自的平面分類。缺少物件或配對不唯一視為 unknown。任一側有疑點一律 hold，兩側都沒有僅標 review-only。沒有檢查道路全寬、未標明的橋隧、挑空或出入口。
- [人工順序](road-queue.csv) 把同框相同道路 ID 涉及的建物合列，按數量排序。沒有來源 ID 的建包疑點各自成列，禁止當成同一路線。先查 f161 的 367565240 和 f104 的 358468950。前者涉及 8 個門牌推估單元，後者 7 棟。需要查明是單元劃分問題、建物年代差異、通廊或高架。不要將一條道路的多處交集當成多份證據。

## 重現

從 repo 根目錄按 [環境準備](README.md) 取得版本相符的快取。保留同一個 769d89c lab 服務。若尚未建置，先依 [鎖版流程](BUILDING-REVIEW.md) 準備 work/base-769d89c，再從該目錄跑 `node scripts/building-evidence/lab.mjs --build` 和 `node scripts/building-evidence/lab.mjs`。不要用另一版本的 lab 覆寫正在審查的快取。

```sh
B=scripts/building-evidence/release
python "$B/road_pack.py" --resume
node "$B/road_review.mjs" --maps >work/evidence/check-roads.jsonl
diff docs/building-evidence/road-review.jsonl work/evidence/check-roads.jsonl
python "$B/road_sheet.py"
python "$B/road_queue.py" >work/evidence/check-queue.csv
diff docs/building-evidence/road-queue.csv work/evidence/check-queue.csv
python "$B/pinned.py" guarded f192 f115
```

建包器版本、腳本、資料或個別審圖指紋變更，快取會重新建立。若版本不同，先確認差異來源。單框用 `road_pack.py --frames f192 --resume` 和 `road_review.mjs f192 --maps`。work/evidence/road-sheets/ 的每對左為來源，右為生成後，正北朝上、同一比例。紅線只畫命中的中心線，點為折線端點。長度標註指框住兩份輪廓所需的外框長邊。不同對之間比例不同。這些是幾何診斷，沒有影像判讀或授權額外來源。完整平面線段、圖板與建包留在 work/，不進公開展頁。

新增批次先用 batch.py 紀錄人工審查，用 road.mjs 產生新框的來源清單並比對舊檔，保留既有批次。把確定的新增列加入 wall-road-hold.jsonl，再依上節重建全量逐棟檔。檢查新增與異動分類，更新 road-review.jsonl 和 road-queue.csv。用 guarded 檢查暫緩建物底邊，檢查牆腳、建物之間的通道、影像指紋後才記入 guard-review.json。verify.py 會拒絕缺列、版本不符、公開展頁有暫緩或遺失來源警示的情況。

## 第七、八批與全量重算

- 新增 149 筆牆腳試作。來源命中 22 筆，建包後另外發現 3 筆。兩批合計保留原底邊 25 筆。林口 f198 的 315、317、318、319、320、336 和住宅道路圖徵 1571573374 交會。關西 f208 有八棟涉及六條來源線，不應整片套用。
- 第二至八批合計 532 筆，兩側同類 111、不同類 1、僅生成後 6。26 框 118 筆列為暫緩。其餘 414 筆僅通過此項平面篩查。來源 112 棟共 124 組配對，按框與圖徵編號歸成 75 組，其中 17 組各含多棟。另 6 筆在人工佇列維持單列。
- 所有新疑點都逐對查看平面圖。交集確認僅限模型，沒有新授權影像或實地地坪證據。沒有刪除門牌推估建物，也沒有修改道路。

### 只在生成後命中的六筆

用 `node scripts/building-evidence/release/trace_roads.mjs >work/evidence/trace.jsonl` 後以 `diff docs/building-evidence/road-trace.jsonl work/evidence/trace.jsonl` 比對。限定同框同道路種類，依鎖版建包器裁切、排除短於 1 m 的路段、以 0.5 m 容差簡化、取位至 0.1 m。重算結果必須與整條已生成折線逐點同序相等，排除重複副本後只有一個候選才列出圖徵。這是幾何配對推論，Worker 並沒有交付道路 ID。更版須重驗。投影建物取第一份來源複本，若遇不同的跨磚輪廓要回到原物件複核。

[對照值](road-trace.jsonl) 每列分別用原始輪廓與生成輪廓，三欄依序為裁切後、簡化後、分米取位後，數字是內部長度公尺，null 代表沒有內部區間。

|框與棟號|原始輪廓|生成輪廓|變化|
|---|---|---|---|
|士林 353|無 → 4.16 → 4.58|0.87 → 4.64 → 5.05|4 點簡化成 2 點。光是改變建物輪廓也會出現交集。|
|南港 104|無 → 無 → 0.03|無 → 無 → 0.02|取位後出現。|
|文德 715|三者均無|0.07 → 0.07 → 0.02|只換輪廓就會出現。|
|竹東 939|三者均無|0.13 → 0.13 → 0.12|只換輪廓就會出現。|
|竹東 1234|三者均無|0.08 → 0.08 → 0.08|只換輪廓就會出現。|
|竹東 3012|無 → 無 → 0.04|無 → 無 → 0.03|取位後出現。|

### 逐框重播與續跑

```sh
B=scripts/building-evidence/release
TODO=$(python "$B/guard_review.py")
if test -n "$TODO"; then
  python "$B/pinned.py" guarded $TODO
  python "$B/guard_review.py" --sheets $TODO
fi
```

可將 TODO 換成一小批尚缺的框號，以空白分隔。逐對看 work/evidence/guarded/框號/compare-*.jpg 和原 PNG 後，將本次判讀寫成以框號為鍵、觀察文字為值的 JSON。用 `python "$B/guard_review.py" --record work/evidence/guard-notes.json` 累加。工具比對父 checkpoint、排除名單、鏡位與所有圖片指紋。既有判讀不會自動覆蓋。重新執行無參數命令查剩餘框。完成後以 verify.py --captures 驗證。原有的南庄重取景沒有牆腳，不列入道路數量。
