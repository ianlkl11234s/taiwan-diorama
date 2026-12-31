---
name: taiwan-building-refinement
description: 在 taiwan-diorama 研究臺灣地形、坡地牆腳、特色建築及實景建築、核對門牌和樓高、檢查圖磚與屋面、開發街屋和聚落規則、執行 Chromium WebGL 前後驗收或從候選批次續跑。Use for Taiwan building evidence, procedural geometry, and visual regression.
---

# 臺灣建物精修

從 repo 根目錄執行。先讀專案規範及 [操作與實例](../../../docs/building-evidence/README.md)。只改授權範圍，保留工作樹、手工模型和正式圖磚。技術路徑已在 scripts/building-evidence/，不要把產生器複製到 Skill 中。

## 選擇工作

坡地或特色建築先看 [實景對位及高度驗證](references/visual-validation.md) 的「坡地與特色建築」節，使用 relief/ 的隔離地形和單棟測試。總統府多角度和門廊細查另依同頁「總統府環景」與 [個案紀錄](../../../docs/building-evidence/OFFICE.md)。

設 `RUN=scripts/building-evidence/run.py`。Node 22.12+、npm ci、Python 3.11+、`python -m pip install -r scripts/building-evidence/requirements.txt`，優先使用系統 chromium，沒有時用 `python -m playwright install chromium`。全新環境第一次會唯讀抓專案圖磚，預留 2 GB。預設只查 12 個代表框，選項如下。

- 地名用 `python "$RUN" --place 三重 --visual`。精確重跑用框 ID。自訂地名可把有來源的座標加入 frames.json。
- 經度、緯度、半徑公尺用 `python "$RUN" --point 121.51025 25.0563 400 --visual`。半徑指取景框內切圓半徑，方框邊長 0.8–3 km。
- 行政區用 `python "$RUN" --region 臺中市 --resume`。查有標記該行政區的框，佇列只有縣市。缺鄉鎮標記時取得有授權的區界再挑框，不能當作全區普查。
- 類型用 `python "$RUN" --frames guishan,hsinchu --type factory --visual`。只讓該類型產生 After，保留周圍建築和整框 QA。三合院須提供三翼，見 [建築類型](references/building-typologies.md)。
- 清單用 `--frames f105,f108`，整批用 `--batch B12`，全臺重點用 `--all`。另跑 `node scripts/building-evidence/census.mjs` 才是全臺來源計數。
- 續跑加 `--resume`，小批可加 `--limit 2`。先讀進度和本機 checkpoint。資料或生成器更新後同樣執行會排回歸。舊的審圖意見需重新核對。
- 只盤點用 `--research` 並查來源目錄及進度。只驗圖用 `--visual-only`。互動驗收用 `--serve`。參見 [實際驗圖](references/visual-validation.md)。

## 每輪執行

1. 比對 HEAD、分支與 docs/coverage-queue.csv、web/campuses/index.json、既有 facts、聚落、地標和本次框。記下經緯度、大小和理由。
2. 依 [資料來源](references/data-sources.md) 查公開來源、專案快取及檔案版本。只下載範圍需要且授權清楚的資料。
3. 依 [授權](references/licensing.md) 核對日期、解析度、座標、再散布與遮蔽。限制寫入研究紀錄。
4. 先留存原始模型。--visual 對同一包複製兩次，先拍 Before。改共享生成器前另存基底版本與產物。
5. 執行 `node scripts/building-evidence/review/reference.mjs`，檢查原始輪廓、樓層依據和衛星分類。合法航照先以已知點對位，街景檢查立面層數與入口，DSM 與 DTM 須同基準。沒有可用影像就記缺口。
6. 依 [品質標準](references/quality-standards.md) 看 issues.json，優先核對切半、針塔、門牌、校舍及廠房。比對原始 ID，不把圖磚重複讀取當重複房屋。
7. 依 [建築類型](references/building-typologies.md) 決定能否重用規則。禁止地名條件，特殊地標另作有出處的校正表。
8. 校正獨立 overlay，保留原資料。僅用可重現證據修正，程序化外觀標 procedural，推論標 inferred。加負面、保護與種子測試。
   - 屋面已有設備時，另依 [支撐檢查](references/quality-standards.md) 做第二輪，記錄保留原因。批次驗收另依 [跨框逐棟複核](references/visual-validation.md) 進行合批、近照、斜視、遠景及收邊重驗。再進行完整場景與鄰棟遮蔽檢查，以 scene/ 重建既有批准、逐框掛接、逐對看圖和封存。
9. 用同包、同時間、同主題和同相機產生 After，記下改動清單。
10. 用 `python scripts/building-evidence/gallery.py` 製表，實際逐對打開看。依 [視覺驗收](references/visual-validation.md) 記錄三個角度。
11. 檢查輪廓、天際線、街廓節奏、載入與幀時間、三角形、draw calls 和記憶體。
12. 對保留地點跑 --holdout --visual，新增規則需選至少三個未參與開發的地點。
13. 依 [故障排除](references/troubleshooting.md) 回查失敗例，修正、重建和重拍，保留缺陷紀錄。
14. 跑 `python scripts/building-evidence/report.py`，更新審圖紀錄與 backlog，驗證所有引用路徑與測試。清楚分列實際校正、推估、人工待判與未取得資料。經授權才提交或開 PR。

研究或視覺限定模式只執行相符步驟，明列略過項目。禁止自動改正式佇列、主入口、地標、水體、光線、材質或直接發布。
