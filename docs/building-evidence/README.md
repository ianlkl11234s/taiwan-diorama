# 臺灣街廓與建物實景校正

最新一輪為 [總統府 14 組環景](OFFICE.md) 和 [逐對驗收](office-progress.json)。

[坡地與特色建築](RELIEF.md) 包含 [判讀與鏡位](relief-progress.jsonl)、[局部誤差](relief-results.json) 與 [全臺坡地警示排序](relief-priority.csv)。

前一輪進度見 [完整場景複驗](SCENE.md)、[逐框判讀](scene-progress.jsonl)、[交疊診斷](scene-conflicts.json) 與 [切角比較](scene-bevel.json)。更早階段為 [逐框整合與建物層檢查](COHORT.md)。

這套工具在隔離環境建立可審查的建物差異。基底為 main 的 b34c8ec，測試日 2026-12-31。原始圖磚、正式產生器、校園與地標檔案都沒有變更。資料使用請先看 [來源與授權](SOURCES.md)，安裝和整合方式見下文與 [handoff](HANDOFF.md)。

## 第二輪更新

[有設備的屋頂](SUPPORT.md) 另查第一輪留下的 829 筆。兩輪合計 2,069 筆通過原包回放，仍有 160 筆超界。這裡與下方第一輪數字不可重複加總。本輪新增的 669 筆中有 436 筆通過校園與道路篩選，見 [分框結果](screened-progress.jsonl)。兩輪皆未更新正式圖磚。原包候選需再檢查手工精修、道路與地標，見 [逐框紀錄](support-progress.jsonl) 和 [第二輪審圖](support-review.json)。

## 結果索引

- [全臺原磚統計](census.json)、[跨磚比較](seams.json)、[已知問題與跨磚異常](known.json)、[圖磚雜湊](tiles.json)、[來源實測](research.json)、[衛星分類對照](satellite.json)
- [逐框進度](progress.jsonl)、[檢查總表](summary.json)、[複查抽樣](review-sample.csv)、[臺中內環修正](tc114.json)、[整合測試](integration.json)
- [逐圖觀察](visual-review.json)、[驗收說明](VALIDATION.md)、[效能統計](benchmark.json)、[逐視角紀錄](performance.csv)、[檢查紀錄](CHECKPOINT.md)、[後續工作](BACKLOG.md)
- [Skill](../../.agents/skills/taiwan-building-refinement/SKILL.md)、[臺灣建築知識庫](../../.agents/skills/taiwan-building-refinement/references/building-typologies.md)、[QA 標準](../../.agents/skills/taiwan-building-refinement/references/quality-standards.md)

### 400 框的進度怎麼讀

重讀 docs/coverage-queue.csv 的 52 批、scripts/campus/sites.json、web/campuses/index.json 和 119 份實體資料。85 個完成框 B01–B11 有 157,360 戶、50,665 筆有樓數依據、67,114 筆 edits、669,680 棵樹。另有 19 個校園檔及 15 個車站檔。edits 也可能只記顏色，不能當作高度修正。原表 **315 框待做**，這次的自動 QA 沒有改寫精修完成狀態。

|範圍|此次結果|判讀限制|
|---|---|---|
|400 框|399 框有完整 Worker QA，609,238 筆非附加建物，18,792 筆問題。f376 彭佳嶼只完成原磚中心查詢，0 筆|各框有重疊，記錄數不等於全臺不同建物數。f376 缺地形，不能宣稱沒有建物|
|confirmed|2,229 筆，包括 2,219 處加蓋超界與 10 處官方內環遺失|確認的是模型對原資料的偏差，並未查證加蓋實際存在|
|第一輪通過校正條件|274 框、1,400 個不同母棟 ID。加蓋裁切 1,390、臺中原環 10。完成框有 410，原待做框有 990|只改候選複本。當時保留 829 筆超界，第二輪支撐檢查另列於上方|
|probable、unknown|8,701 筆可能異常、7,862 筆待證。見 summary.json|一棟可能觸發多條檢查，不能視為錯誤率。沒有以啟發式刪除或加蓋真實建物|
|樓層|擷取既有有來源欄位、非推估註記的校舍紀錄 157 筆，全部唯一匹配。89 筆和原始樓數不同，既有補完已處理全部 157 筆|沒有新測高。來源不是全部都經官方認證。成大雲平大樓 8 層對 v7 的 9 層是回歸案例|

### 重算 v7

讀取專案 v7 5,580 張 z14 有資料圖磚，以包圍盒中心歸屬去除鄰磚副本。計 4,983,812 筆，比舊表少 3。19 m 以上 123,611 筆。30 m 以上、所有環的絕對面積之和低於 160 m² 且非 ov_osm 的有 10,008，比舊表少 5。面積以圖磚中緯度換算，座標量化與分組方式敏感，差異未追到每個上游輸入。不是新增或刪除量。PMTiles SHA-256 與 PLAN-coverage 相同。

包圍盒在 0.4 m 內貼磚線共 6,046。另獨立掃描所有越線與貼邊的原磚副本，67,070 個確實跨越磚線的 ID 均找到其他副本。六個只見單一副本的候選均未跨線。3,126 個副本組的頂點序列不同，其中 3,081 組雙向最近頂點距離不超過一個整數格（各軸分計，約 0.14 m）。其餘 45 組逐筆重投影，與首份副本的最小面積 IoU 0.9652。沒有充分證據重拼或補出另一半。這個方法無法發現上游已切成不同 ID 或所有副本一起缺半的情況。

## 開始使用

從 repo 根目錄執行。用有 JSON import attributes 的 Node 22.12 以上、Python 3.11 以上、curl、Chromium、Mesa EGL。這次使用 Node 24.22.3、Python 3.12、Chromium 156、Linux llvmpipe。首次下載約 313 MB 專案 PMTiles，另按需取高程，預留至少 2 GB。安裝 Python 套件可使用工作區虛擬環境。

```bash
npm ci
python -m venv work/evidence/env
. work/evidence/env/bin/activate
python -m pip install -r scripts/building-evidence/requirements.txt
# 若沒有系統 chromium 才需安裝
python -m playwright install chromium
```

以下為個別可重複使用的命令。預設單次執行會建立並關閉 127.0.0.1:4379 預覽，依序執行即可。

```bash
python scripts/building-evidence/run.py --research --all
python scripts/building-evidence/run.py --place lukang --type arcade --visual --resume
python scripts/building-evidence/run.py --point 120.6918416 24.2393813 400 --visual --resume
python scripts/building-evidence/run.py --region 臺中市 --resume
python scripts/building-evidence/run.py --frames guishan,hsinchu --type factory --visual --resume
python scripts/building-evidence/run.py --batch B12 --limit 2 --resume
python scripts/building-evidence/run.py --batch B12 --resume
python scripts/building-evidence/run.py --all --resume
python scripts/building-evidence/run.py --visual --resume
python scripts/building-evidence/run.py --holdout --visual --resume
python scripts/building-evidence/run.py --point 121.5106 23.8697 400 --visual --resume
python scripts/building-evidence/run.py --place lukang --visual-only --resume
```

- `--place` 比對框 ID 或地名片段，可能有多框。精確選框用 `--frames`。行政區 `--region` 限已登記標籤，400 框僅有縣市，不能代表鄉鎮全境。座標採 WGS84 經、緯，半徑 400–1500 m，方框邊長為兩倍半徑。自選框 bbox 是近似範圍，實際投影用專案 tmerc 與中心邊長。
- `--type` 只讓該類別在 After 產生差異，QA 仍看全框。`--all` 指 400 個計畫框，不含代表框。只研究不建包，只驗圖不覆寫已存在的同版 QA。`--serve` 提供互動檢視，網址路徑為 /scripts/building-evidence/index.html。另開終端加 `--running` 可共用同版服務。不要在使用中重建服務或修改腳本。改碼先關服務重建。
- 完成檢查或六張圖後，原子替換 work/evidence/runs/類型/框名/checkpoint.json。續跑會核對框、版本、畫面、類別與必要檔案，跳過同版完成項。改動 web、建模模組、鎖檔或 QA 規則會重排相關工作。資料指紋含版本目錄與本地 PMTiles 雜湊。遠端同名檔是否已替換、無版號高程快取需自行更新，封存舊 work/evidence 後重跑。partial 用省略 --resume 的指定框重試。
- 只執行過研究時尚無圖磚。至少執行一次一般 QA，再做以下獨立核對。等待整批結束再產生最終摘要，避免混版。

```bash
node scripts/building-evidence/census.mjs > work/evidence/census.json
node scripts/building-evidence/review/seams.mjs
node scripts/building-evidence/review/known.mjs
node scripts/building-evidence/review/reference.mjs
python scripts/building-evidence/review/verify.py
python scripts/building-evidence/review/roundtrip.py
python scripts/building-evidence/gallery.py
python scripts/building-evidence/gallery.py arcade
python scripts/building-evidence/gallery.py factory
python scripts/building-evidence/report.py
node --test tests/building-evidence/*.test.mjs
python -m unittest discover -s tests/building-evidence
```

## 產物和校正流程

原始問題與修改分開存放。work/evidence/runs/all/框名/ 的 issues.json 有地點、經緯度、原 ID 或母棟 ID、索引、來源、快照版次、可信度、證據、修正建議和前後差異。原資料沒有觀測日就寫 null。缺屋候選沒有建物 ID。未提出修正時 after 是 null。overlay.json 保留完整原環與目標環，audit.json 有統計和重試。after-changes.json 記錄真正進入 viewer 的幾何改變，無上游 ID 的程式街屋用 local 索引，必須連同框與位置識別。程序項目的 to 為三角面數，校正項目則為前後面積 m²。

report.py 產生 work/evidence/candidates.jsonl、corrections.jsonl 及 report/。全量檔包括代表和自訂框，篩選 frame 為 f 加三位數才對應 400 框。統計和人工進度核准後再版本控制。review-index.json 為可核對的畫面指紋，不能自動批准。視覺驗收須照 Skill 實際查看成對畫面並保存觀察。gallery.py、report.py 重跑後才反映新的審圖意見。整套案例和獨立整合測試都跑完後可用 `python scripts/building-evidence/bundle.py` 打包。Git 只保留摘要，原始資料和截圖在 work/evidence/。跨機重新執行或解壓有權使用的工作區產物。

完整封存另需 `python scripts/building-evidence/review/heap.py` 與 [整合測試](HANDOFF.md) 產生 heap.json、integration.json，並完成 roundtrip.py。打包時核對同版、覆核總數和已審案例的六圖指紋。不同機器若重拍像素有變化，請重新驗圖並存入本輪紀錄，不能沿用隨附的 capture。webgl.zip 解壓後從 all/index.html 進入，另有 arcade/、factory/。evidence.zip 含全量檢查與局部修正，不含原始圖磚或影像。

資料日期欄請區分版次與調查時間。v7 的 2026-12-24 取自建置紀錄，無法推定逐棟完工或拍攝日期。若切換圖磚版本，也需檢查 audit.js 中的來源標籤及內環適用範圍。

後續批次請讀 [一般建物與坡地複驗](BUILDING-REVIEW.md)，包含獨立對照頁、核准屋頂掛接、固定版本重跑與新版 Worker 驗證。
