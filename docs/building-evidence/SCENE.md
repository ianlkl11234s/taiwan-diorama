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
