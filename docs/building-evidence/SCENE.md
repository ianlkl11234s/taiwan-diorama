# 完整場景與鄰棟遮蔽

此輪沿用 [逐框設備屋面校正](COHORT.md) 的批准清單。比較的是同一包資料在完成第一輪 refine 後，掛接第二輪 429 棟校正前後的差異。地形、道路、植栽、背景和獨立街道構件均由完整 viewer 建立。沒有新取得的實測資料，所有修整屬程序幾何，不推論實際建物是否存在加蓋。

## 重現

詳見 [Skill 操作步驟](../../.agents/skills/taiwan-building-refinement/references/visual-validation.md)。需與前一輪相同的圖資、地形、程式版本。新環境在安裝專案依賴及 Chromium 後使用下列命令。若有完整的本機成果，可省略第一行重建工具。用同一伺服器執行時，拍攝與重建須加 --running。

```sh
S=scripts/building-evidence/scene
python "$S/restore.py"
python "$S/render.py" --jobs 2 --resume
python "$S/contact.py" --frames f064,f103 --width 180
python "$S/contact.py" --width 160
```

- restore.py 使用真實 Worker 重新取得先前審過的母子棟和設備，套用原 plan 及 finish。每框校對既有進度、ID 與 [輸入指紋](scene-inputs.json)，失配需重走審查。只在 work/evidence/scene/restored 寫入依賴，不重建假的 QA 或批准紀錄。可用 --check-cache 對原始快取重算。
- 拍攝以 Vite 在工作目錄編譯原 viewer，使用 Playwright 攔截這個隔離頁的資產。先在原包綁定物件，待聚落、地標、校園、退縮等處理後核對母子關係、設備、保護區與版本。用 bindReviewed 掛接整框，重建建築合批及立面。逐棟比對 ID、非空實體和頂底標高，並凍結場景內其他物件。僅切換 buildings.geometry，兩版重算陰影。這能測試合批與周邊視覺，尚未驗證修改選取、動態重建和編輯器狀態。
- 同一台 Chromium 使用 WebGL、city、eco、無景深，時間 0.37、種子 20261211。停用人車流動和漂浮，跳過未拍攝的 GPU 畫格。每個鏡位先讓 viewer 更新 LOD，固定相機後繪製前後各一張 400 × 300 PNG。以 86° 拍每一棟，變動低於 64 像素另以 89.9° 對準越界區。每框第一棟另拍 45°，變動少於 4 像素時補反向。全景 34°，以 1,400 m 框中心為準。試拍原距離 3,100 m，大甲底座被截斷，改用 3,730 m 並下移中心 125 m，試拍不計入結果。
- 原片、6 個相機數值（位置 xyz 與目標 xyz，場景單位為 km）、視角、來源版本、效能和雜湊在 work/evidence/scene/fNNN/checkpoint.json。Before 第一次繪製含首次編譯，兩版共用一次載入，效能數字是軟繪同步讀回，不能推論真機 FPS。檢查的是模型與街廓一致性，沒有新的對地影像驗證。
- 查看配對表、補拍、可疑區原圖後用 inspect_scene.py 綁定判讀。任何檔案被重拍、程式變更或有未處理疑點都需重新驗證。全批完成後跑 report_scene.py，輸出 work/evidence/scene/index.html、同層逐框紀錄和 work/evidence/scene.zip。封存為內部檢查用，包含模型截圖和診斷，遵守 [資料授權](SOURCES.md)。

### 補拍與離線封存

遇到高低落差大的框，先檢查底座和山頂是否在鏡頭內。梨山 f098 原全景截斷底座，另在隔離目錄重拍所有鏡位。新全景距離 4,550 m、下移 260 m。其他八張重新出圖，與原圖的 SHA-256 完全相符。原與新圖都保留，效能比較僅計主批次。實際操作範例如下，紀錄用當次觀察替換。

```sh
python "$S/wide.py" --frames f098
python "$S/wide.py" --frames f098 --note '已看過的補拍結果'
python "$S/report_scene.py"
python "$S/check_gallery.py"
```

補拍位置在 work/evidence/scene/wide/f098。僅記下已打開並看過的影像。封存會拒絕沒有對應判讀的補拍。check_gallery.py 在暫存目錄解壓，檢查每張圖雜湊與 ZIP 完整性，另由 Chromium 逐框載入並解碼，試用母棟搜尋和切換框號。解壓後從 index.html 開啟。

### 七筆交疊的獨立處理

對原先暫緩的個案，先照常載入這一框已批准的校正，再單獨試掛爭議屋面。以原始鄰棟物件、ID 和合批後的頂點取高度範圍。一般鄰棟以上部牆頂為限，加蓋實體含原生成器下埋的 0.2 m。判定是模型局部座標中的垂向交集與平面交集，不代表真實測量或鄰棟產權。試切結果不混入主清單。

- 只接受一般 tc114 鄰棟，不含手工、地標、懸空或巢狀物件。要求垂直交集超過 0.25 m，第一次裁切能改善指定鄰棟交疊超過 0.25 m²，且剩下不超過 0.05 m²。再用原 finish 收邊和輪廓差集排除殘片，重新核對保留面積、設備外接圓、單一無孔多邊形與包含關係。這些是程序修整的保守界限。
- 正常俯視、斜視以完整場景拍攝。診斷另剔除單一鄰棟外殼的三角形，附屬物和設備仍可能留在原位。不修改場景資料，不把分離畫面當作正常產品視覺。密接屋面常被完全遮住，零像素差不能獨立證明結果。正常視角檢查有無環境退化，診斷圖才能觀察內部接縫。
- 通過的另存 work/evidence/scene/secondary.jsonl。檔案含暫緩原案、鄰棟及再驗證結果，僅供隔離重播。不得將 proof.rings 直接接入正式場景。依 bind.js 先保留原物件，在 shoot.js 依同一版資料重新 bindReviewed、取實體範圍及 resolveConflict，核對判讀指紋後才可取用。停用試切即回到原 429 棟版本，停用整層即回到第一輪。

### 切角試驗

三地門 f167 的 640 號加蓋第一輪切出尖角，604 號也有短齒。用獨立 bevel.js 重查全部批准輪廓，不寫入舊 overlay。規則只檢查有新交點的凸角，短邊 0.1–1.1 m 且相鄰或隔一角有內凹，兩邊夾角餘弦介於 0.58 與 0.995，以短側長度在長側取點。提案須保持單片無孔，保留本輪前至少 98%、最初裁切至少 95%、原加蓋至少 65% 且 8 m²。重新檢查設備外接圓和每層包含關係。只用於程序加蓋。

```sh
python "$S/bevel_pass.py"
python "$S/contact.py" --bevel --width 190
```

這次比較的左側是已掛 429 棟的各自完整場景，右側額外試切。打開 work/evidence/scene/bevel/ 配對表和 PNG。依每框實際順序，以「套」保存切角，「留」沿用原版。例如看過三地門兩棟後的本輪紀錄如下。其餘框亦須逐筆填寫，不自動沿用。

```sh
python "$S/bevel_review.py" --notes '{"f167":["套套","604 短齒略縮，640 尖端改為平口，凹角和方桶保留。"]}'
```

全批 report_scene.py 將回驗每項選擇，另產生 work/evidence/scene/beveled.jsonl。與 secondary.jsonl 分開。先依 bindReviewed 套原資料，再用 bevel-pass.js 比對重新計算的切角目標，不能套未審切角。已選的兩框共三棟均經過兩版全場景試拍。保留 f208 原案，因試切後側邊暗線更明顯。不能從截圖像素差倒推現地尺寸。
