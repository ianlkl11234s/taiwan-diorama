# 逐框整合與設備屋頂複驗

第二輪 [支撐檢查](SUPPORT.md) 把 669 筆原包可回放的校正縮到 189 框 436 筆。這次以 `frame-原始索引` 和母棟 ID 扣掉已看過的 6 筆，重建 **189 框**，每框仍至少有一筆待看。圖資與授權沿用 [來源清冊](SOURCES.md)。校正的是模型內的幾何矛盾，所有加蓋和水塔均為程序生成，沒有推定實際違建、補樓高或增加現地測量。

## 可重跑流程

從 repo 根目錄使用專案指定的 Node、Chromium、Python Playwright 和 Pillow。新環境依 [初始步驟](README.md) 與 [第二輪步驟](SUPPORT.md) 重建 work/evidence/support/screened.jsonl。完整指令與判讀字典見 [Skill 的視覺驗收](../../.agents/skills/taiwan-building-refinement/references/visual-validation.md)。不要開兩個程式寫同一批框。

```sh
C=scripts/building-evidence/cohort
python "$C/capture.py" --frames f001,f004 --jobs 1 --resume
python "$C/capture.py" --jobs 2 --resume
python "$C/contact.py" --rows 12 --width 180
python "$C/recheck.py" --resume
python "$C/contact.py" --finish --rows 10 --width 200
```

- 可用 `--limit 2` 先跑兩框。自行啟動 lab.mjs 時加 `--running`。靜態預覽包須與目前專案版本相符。若來源或程式更新，重新建 lab、重建 QA 和預選。工具會檢查資料、生成器、品質、支撐版本以及逐框輸入與截圖 SHA-256。舊的六筆若有版本改變必須重拍或清空舊審查後重新排隊。
- 每框實際跑 Worker。以新複製的包建立支撐檢查，接續執行 web/main.js 的地形、聚落、校園、道路、地標、樓高、車站、街屋與低屋頂邏輯，再套第一輪 refine。Vite 僅在隔離 bundle 引入這些原始區段，錨點重複或消失就拒絕建置。絕不以原索引覆蓋已變動的物件。手工替換、母子掛接變動或設備不符記為 held。對同框存活者一併組裝 Before 和 After，檢查頂點、母棟 ID、加蓋幾何存在和屋面標高。已看過的鄰棟也參與 After。
- 重用專案 viewer 的 Chromium WebGL context、透視相機、合批幾何、立面、city 材質及光源。f221 僅用於初始化相同日光，每框重建山谷遮蔽和街燈貼圖。固定 1,400 m 框、seed 20261211、時間 0.37、eco、無景深、384 × 288。主要驗收是**獨立建物層**，未繪製地面、植栽、道路、活動物件、獨立裝飾與後製。空白可能是街道、前景或取景框邊界，無法用作缺屋證據。完整 viewer 比對另列。沒有修改正式 renderer。
- 每一組先瞄準原屋面重心，朝最大越界部分取景。82°、45°、32° 各拍兩張，幅度較小時另以 89.9° 瞄準最大越界區。相機陣列依序為方位、仰角、距離、目標東北座標與相對高度，距離和座標單位為公尺。原圖、視角與效能見 `work/evidence/cohort/fNNN/checkpoint.json` 和同目錄 PNG。聯絡表每組左前右後，第二對是補拍特寫，無特寫時為同一組俯視差異區原圖裁切。像素統計可能包含鄰棟或陰影變化，不能單獨證明目標已修好。
- 用 `review.py --keys` 搭配 `--notes` 寫入逐張判讀，沒有預設通過。重拍後圖片指紋不同會使舊紀錄失效。背景遮蔽時加跑 `python "$C/context.py" --reverse f064-7463`，以另一側鏡頭檢查整場景。另可用 `python "$C/isolate.py"` 只抽取難判讀的母子棟與設備，暫移道路及鄰棟，比對幾何。分離示意不能獨立當作整框驗收。

## 收邊與限制

旗山 f009-1928 的原加蓋超出母棟。相交後，內凹旁出現約 0.19 × 3 m 直立薄片。通用規則只檢查已通過支撐驗證的程序加蓋。兩端凸角、兩長邊方向內積至少 0.98、端邊對長邊單位向量內積絕對值不超過 0.35、末端與根部至多 0.65 m，兩側牆長至少 1.5 m，才嘗試回切短側長度。凹槽和寬翼保留。逐次回驗面積、母棟包含、單片無洞、設備外接圓、保留原加蓋至少 65% 且 8 m²、保留第一次裁切至少 95%。數字僅為程序模型保守門檻。布林運算失敗保留第一次裁切。

獨立複驗在 `work/evidence/finish/`，同框第一次裁切對照第二次收邊。仍要逐張看圖，以 `review.py --finish` 另存判讀。沒有通過收邊條件的狹翼保留。原始照片、未分離的混合輪廓與可載入資料均不提交。

## 接線與回退

兩組都完成觀察後執行以下步驟。輸出 cohort.zip 和 finish.zip 為內部驗收封存。新的 `overlay.jsonl` 由最後一行另外產生，與照片封存分離。

```sh
python "$C/review.py" --package
python "$C/review.py" --finish --package
node "$C/assemble.mjs"
```

隔離工具在 `work/evidence/cohort/overlay.jsonl` 每框一列，含 bundle 和 targets。讀入與目前框符號一致的單列後，依 [交接文件](HANDOFF.md) 使用。這個載入器做整框驗證，其中一筆失配就拒絕整框，不能靠移除驗證繞過。無資料或停用時使用未修改的模型包。未啟用於正式應用。
