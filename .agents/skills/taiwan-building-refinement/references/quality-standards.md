# 品質標準

以 ID、原輪廓、地點、座標、相同版次為鍵。精修前後保存 JSON。切框邊緣、洞、多邊形、懸空層、塔身、地標和手工資料優先排除。異期影像、門牌偏移、屋頂視差、地下車站或馬賽克都可能造成誤判。

|層級|可執行處置|
|---|---|
|confirmed|可重現的模型內部矛盾或人工複核的獨立佐證。只有範圍和來源明確且通過保護檢查才能建立校正，不能自動拆除|
|probable|針塔、門牌面積、道路或鄰房相交超過門檻。回查門牌、建照、建物部件與地上層|
|unknown|可能為庭院、操場、防火巷、山坡入口、停車場或年代差。保留原狀|

數值門檻以 scripts/building-evidence/audit.js 為準。看母棟、附加物、屋頂和水塔索引是否仍正確。面積須為正、頂點有限、坡頂投影面積等於足跡、孔洞無三角形跨越。新增密度規則先確認沒有吃掉人行空間。每輪跑 `node --test tests/building-evidence/*.test.mjs`，再跑既有校園、聚落、街屋、屋面與高度檢查。QA 在原始包，真正套用在校園與地標之後，兩者不可混計。

## 回放與來源精度

- 先跑 `node scripts/building-evidence/review/seams.mjs` 和 `node scripts/building-evidence/review/known.mjs`。以全球整數坐標逐 ID 比對跨磚副本，區分量化、頂點簡化及面積不符。沒有鄰磚副本時先查它是否真的跨界。
- 針對已有官方內環的固定基底跑 `python scripts/building-evidence/review/verify.py`。舊版候選失效時先看 diff，禁止直接變更版本欄使驗證過關。生成新候選後還需重驗。
- 全批結束跑 `python scripts/building-evidence/review/roundtrip.py`。逐框重建 Worker 結果、重算可套用清單、檢查原環未變與母棟 ID、樓高、數量、面積並再次 QA。可直接重跑，重用通過且指紋未變的框。此步只證明模型內一致性。
- 先讀 docs/building-evidence/HANDOFF.md。整合 patch 由下一輪經授權者在獨立副本驗證。實驗預覽不需要套用 patch。

## 屋頂設備與加蓋

限已完成一般 QA 的佇列框。從 repo 根目錄依序執行，執行前讀 [第二輪驗收與案例](../../../../docs/building-evidence/SUPPORT.md)。

```bash
python scripts/building-evidence/run.py --all --resume
python scripts/building-evidence/support/extract.py
node scripts/building-evidence/support/summary.mjs
node scripts/building-evidence/support/campus.mjs
python scripts/building-evidence/support/verify.py --jobs 2
python scripts/building-evidence/support/streets.py --jobs 2
```

- 保留第一輪 checkpoint。第二輪在 work/evidence/support/，先比對 summary.json、verified.json、decisions.jsonl 與逐框 progress.jsonl。只有 audit 完成的框會進入，缺測不可算零。改過資料、幾何規則或檢查器，重新由第一步開始。
- 僅處理程式生成的 roof_add，單一交集且不含洞。投影包含在原加蓋和母棟內。設備中心到所有邊界的距離須同時符合既有 1.2 m 下限與外接圓半徑加 0.05 m，前後都檢查。這是模型保守門檻，沒有建築法規或現地實測意義。
- 設備和母棟都不移動。若存在上層、保護標記、幾何衝突或不確定的掛接，保留原值。校園替換後不可拿原索引硬套。用 support/link.js 追蹤存活物件，再驗 ID、輪廓、樓高、設備與保留區。
- 選候選索引重跑 support/visual.py，再逐張檢查與記錄，見 [視覺驗收](visual-validation.md)。框內模型問題與實體建物問題需分開統計，不從裁切面積推算違建或樓地板面積。
- 校園縮小檢查後，再看 streets.jsonl 的全框道路退縮衝突。screened.jsonl 僅供預選，仍要在 viewer 的建築合批前做 link 驗證。道路步驟使用原 DEM 近似，並保留山城框待人工比對。

## 裁切後的窄突出

先確認支撐，再用 cohort/finish.js 檢查程序加蓋。僅收回兩側近乎平行、端點均為凸角、寬度和根部距離不超過 0.65 m、兩側至少 1.5 m 的孤立末端。不可填平槽口。保留至少前次裁切面積的 95%、原始面積的 65% 及 8 m²，重驗單片、無洞、三重包含和全部設備。這些數值只控制模型外觀。若拓撲不確定，保留原裁切。新規則需另用 recheck.py 重拍與審查，不能繼承舊圖結論。入口見 [跨框逐棟複核](visual-validation.md)。
