# 目視與效能

1. 以 `python scripts/building-evidence/run.py --visual --resume` 及 `--holdout --visual --resume` 準備。原始畫面來自 web/gen/test.html 和 viewer.html 的 WebGL canvas，使用 Vite build。開發伺服器可能沒有 JSON 模組。不得以生成圖或測試通過取代目視。
2. 同一個 Worker 包、相同材質與鏡位各跑兩次。核對 checkpoint.json、perf.json、after-changes.json。先等 settled，檢查 WebGL 錯誤和相機，避免街道細節晚到。時間 0.37、city、eco、無景深、seed 20261211，俯視 72°、斜視 45°、遠景 30°。原檔在 work/evidence/runs/all/框名/，指定類型則 all 改為類型。
3. `python scripts/building-evidence/gallery.py`，類型指定時在後面加英文類型。開啟 index.html 或逐張用影像工具讀 sheet.jpg。左右依序 Before、After。放大原圖核對可疑處。記錄街廓、建物間距、山坡穿插、屋頂越界、保護地標及畫面有無截斷。差分像素只定位。無命中就寫無變化。
4. 記下同機同設定的 worker 建包、載入、三角形、draw calls、建物 buffer、估計 GPU 記憶體、JS heap、同步讀回幀時間。軟繪受並行工作、快取與 GC 影響。要判定手機或 GPU 幀率須在實機交錯重測。
5. 將人工結果寫至 docs/building-evidence/visual-review.json，鍵為框 ID，值包括 generator、data、三視角觀察與狀態。僅在同版同框下複用。無對應審圖檔視為只拍未驗。另三框保留到規則固定再測，不用結果反向硬編碼。

6. 用 report.py 取得 work/evidence/report/review-index.json 的 site、data、generator、capture。實際看完該六張圖才可抄入 visual-review.json 對應鍵，填 top、angle、far、notes、date 和 status。capture 是依序串接三對 PNG SHA-256 再雜湊。圖片重拍且雜湊改變後需重審，禁止自動通過。指定類型用 類型/框名 作鍵，依 report.capture_id 求指紋。更新審圖後再跑報表。

同頁依序載入會暫留上一個 iframe 的物件。若 heap 變化過大，跑 `python scripts/building-evidence/review/heap.py`。各模式另開 context、交換載入順序並請求回收。保留原量測，不從單張畫面外推手機幀率。
7. 圖面檢查重點包含折面設備是否漂浮或被遮、內院中間有沒有面板、棟間是否留出原巷道。本輪彰濱重拍後跳過平屋頂設備，未驗證真實太陽能板位置。七期遠景幾乎無變化、三星沒命中農舍都要如實記錄。
