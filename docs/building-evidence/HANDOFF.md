# 整合交接

本分支只含建築實驗、測試、文件和 Skill。正式 viewer、圖磚、手工地標、光影、材質與水體均未套 patch。從 main 的 b34c8ec 開分支。先審查光影工作合入後的變更，再由共用入口負責人決定是否採用，未部署。

## 三種接法

1. 零修改檢視。從 repo 根目錄執行 `python scripts/building-evidence/run.py --serve`，開啟輸出的本機 URL。按 Before 或 After。程式以 Vite transform 注入真實 Worker 和 viewer，入口字串不是唯一時會停止。使用原有建物 batch、低屋頂、街屋 survey、騎樓和特殊地標，沒有另一套 Three.js 場景。
2. 只回放資料。用 `python scripts/building-evidence/review/verify.py` 驗證 [tc114.json](tc114.json)。取同版剛產好的 Worker 包，在進入校園覆寫前用 `review/replay.js` 的 `replay(pack, bundle, current)`。current 由目前執行環境算出 data、generator、quality，bundle 用對應 frames 元素。函式重跑 audit，比對名稱、版次、原 ID、索引、來源、座標、原環、重新推導的目標環。任一筆不符整批拒絕，成功則回傳含新建物陣列的包。局部 x 東、y 北，單位公尺，原點是該框中心，不可跨框搬移。需保留原始小洞資訊，無 voids 的舊包不能回放內環。完整屋頂候選由 report.py 匯出，按框把 edits 與同版 checkpoint 封裝，不能直接拿索引改正式資料。
3. 試接即時計算。[integration.patch](integration.patch) 為待審 patch，僅 3 檔。Worker 保留臺中原本被過濾的內環。viewer 在 surveyRoofs 之後、buildingGeometry 之前讀 `?buildings=candidate`，只改 viewer 複本。rooftops 在遇到 refinement 時略過只適合平頂的設備。省略此參數即停用。參數加在 viewer URL，外頁不會自動轉傳。這是獨立功能預覽，沒有更動 UI。

### 重現 patch 測試

在本分支根目錄執行。以空的忽略目錄做一次性建置，不對共用工作樹套用。

```bash
set -e
D=work/evidence/patched-main
mkdir -p "$D/scripts/building-evidence"
git archive b34c8ec | tar -xf - -C "$D"
cp scripts/building-evidence/refine.js "$D/scripts/building-evidence/"
git apply --check docs/building-evidence/integration.patch
( cd "$D" && patch -p1 -i ../../../docs/building-evidence/integration.patch && npm run build )
python scripts/building-evidence/review/integration.py
```

腳本從隔離 Worker 載入潭雅神綠園道中心附近的 800 m 包，再由 Playwright 同源提供上一步實際打包的 viewer。檢查開關前後 14014179050936 的環數、原包未變、棟數相同、生成命中和 WebGL error。單獨驗證 Worker 內環輸出另見 verify.py。本次直接用完整基底建置成功，最初只複製 web 與部分資料時 Vite 因缺少頁面產物失敗。正式接入若移動 refine.js，記得同步更新 import。正式 Worker 輸出需評估額外陣列大小及快取 schema。

### 接入前仍要做的事

- 不同階段的資料不可相加。QA 位於判讀覆寫之前，最終 preview 位於手工處理之後。校園、地標、保留範圍、低屋頂、既有塔身、上方其他增建及水塔都可能讓某筆修正不適用。某些手工外觀只有色碼，若新分支換欄位，應先補保護測試。
- `b.hip` 借用既有屋頂三角面格式。退縮塔以基座高更新 viewer 的 b.h，塔頂另由 hip 補到原高。挑選器、樓層文字、匯出、AO、動態切換街道和高度實驗須再核對。只驗固定 camera、city、eco、無景深。不能直接宣告完整產品相容。
- 以同版原包重新計算，避免在已改過的 blds 上反覆套。若正式支援切換，要保留原始資料、重建 picker、屋頂及街道裝飾並釋放舊 GPU buffer。既有 LOD 會裁掉遠距設備，程序輪廓仍列入建物合批。資源受限可傳 `detail:false` 只關閉街屋小量體。
- 先做單類型或純幾何校正，重新驗收 12+3 框。與其他 Session 檢查共用入口、合併後圖層與色彩。回退時去掉 URL 參數，或撤銷以上三處接線。禁直接上傳候選圖磚。

## 第二輪有設備的屋頂

[支撐校正與驗收說明](SUPPORT.md) 的 link 函式可在主程式的資料複製點建立，再到 buildingGeometry 之前解析。隔離範例見 [viewer.mjs](../../scripts/building-evidence/support/viewer.mjs)。先讀本版計畫與套用前排除清單，拒絕失配的整組，不准拿原包索引套進經過聚落或校園替換的陣列。不要先改原包再讓 viewer 重複套用。可選坡頂的交集閉合錯誤僅在第二輪 viewer 退回原頂，移植時需保留此保護，舊版 integration.patch 本身沒有包含該邏輯。

## 逐框驗收版

依 [COHORT.md](COHORT.md) 產生本機 overlay。新入口為 `scripts/building-evidence/cohort/overlay.js`。只試接使用者明確選定的框。current 要從當次建包的獨立版本清單提供 data、generator、quality、support，不能直接照抄候選的版本。先從乾淨的複製包綁定，再套用原有人工處理及第一輪，最後將結果交給幾何生成和後續選取。示意如下。

```js
const resolve = bindReviewed({ meta, buildings: blds, features: feats },
  row.bundle, current, row.targets)
// 同一批物件依序完成原有前處理及第一輪校正
const checked = resolve({ meta, buildings: blds, features: feats },
  (x, y) => placePlan?.covers(x, y))
const meshData = buildingGeometry(checked.buildings, surf, checked.features)
```

介面回傳新陣列，不原地修改母棟、原生成包或圖磚。不要只替換 meshData 而沿用過期 picker、街屋或裝飾快取。正式試接時應共用 checked.buildings，切換時重建相關快取。任何錯誤回到未套用版本並記錄。動態切換、不同材質分支、低階 GPU 及匯出仍需後續測試。此接線未放入共用入口。

## 完整場景回歸

[SCENE.md](SCENE.md) 列出精確輸入的重建、補拍與包裝指令。以 scene/bind.js、shoot.js 為實際掛接範例。沿用上方 bindReviewed 介面。主批次為 188 框的 429 棟，不受試切影響。後續兩層預設停用，分別讀 scene/secondary.jsonl（與指定鄰棟的殼體交疊）和 scene/beveled.jsonl（原 429 棟內的短尖）。先核對輸入與程式指紋，依同版實體及設備重算，任一失配整框拒用。這兩層分別相對 429 棟基準拍攝，未為正式應用提供多層編輯或動態更新功能。不要把審查截圖、工作區混合輪廓或設定寫回正式資產。

本輪在同一個 viewer 場景保留其他物件及材質，切換建物批次、重算陰影，目的是與同一個前景比較。快取與點選聯動仍需另外驗證。未改共用檔。若平行分支更新 viewer 或生成器，重新算版本、依新來源重驗，不得重貼舊批准。

三個正常近景難辨案例另用 orbit.py 核對。大甲 f103-10783 以 resolveConflict 複驗 0.0363 m² 的殘邊，獨立結果為 work/evidence/scene/repaired.jsonl。只重新驗證過這個目標，不跨框搬用。與同框 f103-10924 的暫緩試切各自比較，未將兩個新提案同時套用。原清水信義新村和葫洲站的目標已無該鄰棟交集，不另產生修正。

核對 dev 2cf578c（含 PR #29），與本分支相對共同基底的變更路徑沒有交集。Git merge-tree 檢查無文字衝突，viewer 的各個插入點在該版本均只出現一次。未合併或部署，這不是新版光影或選取快取的功能驗收。以新基底重算生成器版本再進行回歸。

## 坡地與特色建築的隔離掛接

[本輪](RELIEF.md) 的最小接點見 scripts/building-evidence/relief/viewer.mjs。只在 Vite 暫存建置內讓 buildingGeometry 接受已驗證的底標高及單棟建構函式，沒有改寫正式 web/。shoot.js 使用同一份已完成聚落、道路、校園與地標處理的資料複本，比較合批後的建物與地形索引。只有方框與指定來源可套用。這不是正式上線 patch。

若取得整合授權，先把 groundPlan 的輸出留在 viewer 複本。地形 index 和對應 surface.splits 要成對啟用並在地形重建後失效，不能只替換繪圖索引。驗證選取、道路與植栽貼地、陰影、匯出和動態更新。特色建物另用指定場址及唯一來源 ID 的校正表，任何保護檢查失敗即保留原作。尚未把這些修改與所有加蓋層或 dev 光影一起回歸。
