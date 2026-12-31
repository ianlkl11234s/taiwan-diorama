# 目視與效能

1. 以 `python scripts/building-evidence/run.py --visual --resume` 及 `--holdout --visual --resume` 準備。原始畫面來自 web/gen/test.html 和 viewer.html 的 WebGL canvas，使用 Vite build。開發伺服器可能沒有 JSON 模組。不得以生成圖或測試通過取代目視。
2. 同一個 Worker 包、相同材質與鏡位各跑兩次。核對 checkpoint.json、perf.json、after-changes.json。先等 settled，檢查 WebGL 錯誤和相機，避免街道細節晚到。時間 0.37、city、eco、無景深、seed 20261211，俯視 72°、斜視 45°、遠景 30°。原檔在 work/evidence/runs/all/框名/，指定類型則 all 改為類型。
3. `python scripts/building-evidence/gallery.py`，類型指定時在後面加英文類型。開啟 index.html 或逐張用影像工具讀 sheet.jpg。左右依序 Before、After。放大原圖核對可疑處。記錄街廓、建物間距、山坡穿插、屋頂越界、保護地標及畫面有無截斷。差分像素只定位。無命中就寫無變化。
4. 記下同機同設定的 worker 建包、載入、三角形、draw calls、建物 buffer、估計 GPU 記憶體、JS heap、同步讀回幀時間。軟繪受並行工作、快取與 GC 影響。要判定手機或 GPU 幀率須在實機交錯重測。
5. 將人工結果寫至 docs/building-evidence/visual-review.json，鍵為框 ID，值包括 generator、data、三視角觀察與狀態。僅在同版同框下複用。無對應審圖檔視為只拍未驗。另三框保留到規則固定再測，不用結果反向硬編碼。

6. 用 report.py 取得 work/evidence/report/review-index.json 的 site、data、generator、capture。實際看完該六張圖才可抄入 visual-review.json 對應鍵，填 top、angle、far、notes、date 和 status。capture 是依序串接三對 PNG SHA-256 再雜湊。圖片重拍且雜湊改變後需重審，禁止自動通過。指定類型用 類型/框名 作鍵，依 report.capture_id 求指紋。更新審圖後再跑報表。

同頁依序載入會暫留上一個 iframe 的物件。若 heap 變化過大，跑 `python scripts/building-evidence/review/heap.py`。各模式另開 context、交換載入順序並請求回收。保留原量測，不從單張畫面外推手機幀率。
7. 圖面檢查重點包含折面設備是否漂浮或被遮、內院中間有沒有面板、棟間是否留出原巷道。本輪彰濱重拍後跳過平屋頂設備，未驗證真實太陽能板位置。七期遠景幾乎無變化、三星沒命中農舍都要如實記錄。

## 有設備的屋頂

完成第二輪 QA 後執行 `python scripts/building-evidence/support/visual.py f005:4205 f023:2862 f292:1766 f359:1927 f217:1245 f009:1988`。索引僅適用此版。資料更新時先從 decisions.jsonl 找到同框、同 ID 及位置，核對來源後再選新索引。左側是第一輪 After，右側只改該筆。圖在 work/evidence/support/visual/框號-原索引/。先打開 sheet.jpg 再查原尺寸，檢查 74° 近俯視、45° 街廓與 32° 遠景，留意孔洞、底座懸空、遠景截邊及鄰棟遮蔽。用 checkpoint 與 perf 核對相機、掛接和指紋。失敗、沒有顯著差異、被覆寫或未目視都要獨立標記。

以 `python scripts/building-evidence/support/profile.py f009:1988` 交換順序做同鏡頭獨立記憶體與幀時間試驗。執行 `python scripts/building-evidence/support/report_review.py --results`，檢查當次 measurements.json 的像素、checkpoint 和 capture，再用眼睛確認每對圖。support-review.json 僅記錄實際看過的畫面。舊版僅接受已審查的原 checkpoint 與原圖，不當作新版回歸。人工查核 results.json 後把結果保存到 docs/building-evidence/support-results.json。加 `--package` 會核對所有紀錄並輸出 work/evidence/support.zip。檢查 pitchSkips 與外部附屬圖層失敗紀錄，分別說明回退方式及無法驗收的框。

## 跨框逐棟複核

先完成 support 階段的 `screened.jsonl` 與原來的人工審查。確定 `support-review.json` 仍指向當時的 ID 與資料版本。新資料若有舊 ID 但拍攝指紋或資料不同，先封存舊審查，重建清單後再跑。下例從 repo 根目錄操作。隔離伺服器若已由 lab.mjs 啟動，可在兩個拍攝指令加 `--running`。一個工作目錄同時只用一組相同階段的拍攝程序。

```sh
C=scripts/building-evidence/cohort
python "$C/capture.py" --frames f009,f017 --jobs 1 --resume
python "$C/capture.py" --jobs 2 --resume
python "$C/contact.py" --rows 10 --width 200
python "$C/recheck.py" --resume
python "$C/contact.py" --finish --rows 8 --width 210
```

1. 首次開啟 city viewer 等待 settled。每框載入真實 Worker 包、重新執行場景替換至 buildingGeometry 前、沿用 viewer 材質與日光。Before 是第一輪完成後，After 是本框存活且通過檢查的全部屋頂一起校正。此前已逐筆看過的鄰棟仍在合批，避免缺掉相鄰變化。每張為建物層 WebGL 畫面，沒有樹木、地表、街道與後製。看環境或遮蔽問題時另跑 support/visual.py 的完整場景，不用單層畫面主張地表正確。
2. 逐列開啟 work/evidence/cohort/sheet-*.jpg。每組左前右後，依序是 82°、越界處 89.9° 特寫或俯視原圖裁切、45°、32°。靠邊時遠景有大幅留白。看不清就開框目錄內的 PNG，特別查屋頂孔洞、設備懸空、殘留窄牆、內凹被封、前景遮擋。不可依像素差代替判讀。finish 目錄的左右是裁切後及再收邊，須獨立複驗。
3. 每看完一組，執行 `python "$C/review.py" --keys 框號-索引 --notes 三字紀錄`。可同時指定多個鍵和對應紀錄，順序必須一致。加 `--comments '{"框號-索引":"實際所見"}'` 補充。複驗在 review.py 加 `--finish`。第一字選「角、凹、邊、缺、尖、細、遮」，第二字選「見、微、遮、同」，第三字選「密、疏、界、同、遮」。依序為俯視或特寫變化、斜視可見度、遠景特徵。定義見 review.py 的 TOP、ANGLE、FAR。看不清和有疑慮的近照一律選「遮」並補充說明，暫緩套用。未拍或失配不填假紀錄。
4. `observations.json` 每筆綁定輸入和影像指紋。新照片有變必須重看。所有框完備後跑下列核對。複驗未過的收邊不要加入 targets。確認沒有重新引入排除項後才將 results、progress、observations 摘要存入 docs/building-evidence/ 對應階段紀錄。原始拍攝、混合圖資、套用資料一律留在 work/。不要用篩選數或局部修正數當作正式採用數。

```sh
python "$C/review.py" --package
python "$C/review.py" --finish --package
node "$C/assemble.mjs"
```

### 完整場景與鄰棟遮蔽

前一批完成後，依 [完整場景紀錄](../../../../docs/building-evidence/SCENE.md) 進行。不可拿只畫建物的結果當作完整場景。

```sh
S=scripts/building-evidence/scene
python "$S/restore.py"
python "$S/render.py" --frames f064,f103 --jobs 1 --resume
python "$S/render.py" --jobs 2 --resume
python "$S/contact.py" --frames f064,f103 --width 180
```

- 已有 cohort/overlay.jsonl 及整套本機 QA 時可略過 restore.py。新工作區用真實 Worker 及既有進度重算支撐和收邊，只在版本、框與內容指紋全符時回放。重建、拍攝都可加 `--running` 沿用 lab。試跑 `restore.py --limit 2` 只驗證依賴，不會發出整套資料。輸入已變需從 QA、支撐和審查重來，不能以換指紋沿用舊批准。
- 逐張查看 work/evidence/scene 的配對表與必要的原圖。roof 表第二對是特寫或裁切，block 是 45° 與全景，reverse 是補拍。probe 左起為另案試切的正常俯視、斜看與隱藏鄰棟外殼的診斷。最後一對可能保留鄰棟設備，只用來查被擋住的接縫。不可把剖看時的懸空誤報為完整場景缺陷。
- 檢查地形及街廓是否移位、角落是否截斷、天際線與遠景密度、設備支撐和新生薄翼。像素差為零不代表沒有掛接，像素差很大也不保證修好。查同一個母棟 ID、加蓋實體、相對標高和位置。若場景遮蔽記「遮」，難辨記「同」，不得當成親眼看到收邊。疑點標「疑」並附說明，修復後重拍且重新判讀。
- 每批按畫面順序以 `inspect_scene.py --frames 框清單 --blocks 各框兩字 --roofs 各框逐棟代碼` 記錄。每框一組，空白分隔，每組近景字數必須等於該框已批准棟數。第一組為斜視「街樓界疏疑」和全景「密疏混坡疑」，第二組每棟取「角邊凹微遮同疑」。無已批准建物用兩個選項各填一個 `-`。代碼定義在 inspect_scene.py。說明用 `--comments` 傳入以框號為鍵的 JSON。舊暫緩另以 `--probes` 傳入框號對應的物件，其中 status 為 hold 或 isolated，text 為實際觀察。僅在母棟、鄰棟及垂向交疊有模型依據，設備支撐無損且圖像核對後才可列入獨立複驗。
- 全部完成後先確認續跑為 0，再執行 `python "$S/report_scene.py"`。逐框核對觀察指紋和截圖後才可封存。只提交 scene-results.json、scene-conflicts.json 和 scene-progress.jsonl 摘要及文件。完整幾何、驗收包、混合來源均留在工作區。未啟用正式入口。
- 高差大的框若全景截到山稜或底座，使用 `python "$S/wide.py" --frames f098`，檢查 wide/f098/ 中的各對原圖後，再以同一指令加 `--note` 並寫下具體觀察。框號請換成實際案例。完成封存後以 `python "$S/check_gallery.py"` 驗證離線圖庫，這項測試不能取代目視。
- 封存前另跑 `python "$S/bevel_pass.py"` 和 `python "$S/contact.py" --bevel`。這一組左側已含批准的屋面，右側只在尖端做額外試切。按 SCENE.md「切角試驗」逐筆輸入 bevel_review.py 的註記與選擇。不可僅依尖角條件批准，陰影加深或難以分辨時保留原版。三份資料依序為原批准、暫緩複驗、切角，後兩份均可獨立停用。
- 已有正常斜視、尚無自動反向照且有遮擋時，另用 `python "$S/reverse.py" --frames f226` 補拍。核對 reverse/框號 下的兩張圖，再用 inspect_scene.py 重新記錄該框所有近照與 --comments，補拍影像也會併入離線封存。正在執行主批次時加 --running 沿用相同 viewer。
- 越界位置上方疑有另一屋面時，用 `python "$S/orbit.py" --keys f384-5953 f103-10783 f232-2958`。依實際索引換鍵，檢視 orbit/框號-索引/ 內五對 PNG，用 orbit_review.py --notes 傳入以鍵對應實際觀察的 JSON。垂直射線只證明命中點的模型高差，需另查整個鄰棟投影交集，診斷照不可代替正常視圖。

## 坡地與特色建築

用 [隔離完整場景操作說明](../../../../docs/building-evidence/RELIEF.md) 搭配以下指令。第一次執行 compare.py 會檢查圖磚及 OSM 控制點。若資料不一致，先核對來源及幾何，不要只改紀錄中的 ID 或雜湊。

```sh
R=scripts/building-evidence/relief
python "$R/priority.py"
python "$R/compare.py" --frames f098,f156 --resume
python "$R/compare.py" --frames presidential-office,cks-memorial --resume
python "$R/compare.py" --frames f296,f035,f090 --resume
python "$R/report.py" --frames f098
```

1. 依舊稽核的坡度警示選框。在地形索引、道路、手工聚落、校園和保護範圍就緒後才驗收。只讀既有高程。禁止對付費、授權不明或缺測來源自動補值。
2. 查 RTIN 兩側三角形和牆周邊的格線交點，區分顯示偏差、實際網格離地與真實地形不確定性。報告額外抽樣誤差和退步數。地標按個案查主體與附屬部件、庭院、朝向、承接面和階梯位置。對準原輪廓不代表已驗證現況高度。
3. 逐一打開 work/evidence/relief/框號/compare-*.jpg。近景受擋時查看 wall-索引 的原圖。核對是否穿地、落空、階梯出界、塔樓移到錯側、框緣被截或材質異常。以 report.py --frames 單一框號 --note 加上實際觀察。改動後重拍再記錄。
4. 本輪完整集合為 compare.py 預設的 14 框及上述額外三框，全部複核後執行 report.py --publish-report 和 priority.py。這只產生本機檔案。重新取得最新圖資或改生成規則後需再審。使用其他區域時另定集合與進度路徑，避免誤覆本輪成果。

## 總統府環景

1. 只在 1 km 固定框使用 office/。先重讀 v7 主體、前方兩個 ID、相連屋頂加蓋、既有斜屋面和凱達格蘭大道。Worker 和 viewer 的陣列索引會改，依 ID 和 on 關係重找。任一輪廓、附著物、保護狀態或方向檢查失敗就停用該適配並記錄。
2. 從 repo 根目錄執行 `python scripts/building-evidence/office/render_office.py --resume`，再執行 `python scripts/building-evidence/office/gallery.py`。打開 work/evidence/office/index.html。對照基準是 relief 已對位版本。不要把圖磚或舊版幾何當作實景照。
3. 逐對看八方位、正俯視、門廊、塔冠、角樓、庭院與遠景。特別查拱門是否被不相關屋頂遮住、屋脊有無蓋住內庭、背立面和旗桿是否截斷。圖面有疑點先查實際附著物，不移除鄰棟來取景。
4. 重新拍攝後以 capture.json 中每對原圖指紋與 docs/building-evidence/office-progress.json 比對，有變更需重新人工審圖。更新 OFFICE.md 和進度，記錄量測與推估的界線。這是單一地標研究，不能套至其他官署。

## #27 後續坡地佇列與網站驗證

先讀 [一般建築接入與複驗](../../../../docs/building-evidence/BUILDING-REVIEW.md)。用 release/batch.py 選取下一批，不用重新排序原始 400 框。從 repo 根目錄執行 release/pinned.py 鎖定原始 Worker。逐框看 top、angle、far、detail 和每個牆腳，畫面受阻才用 detail 補拍。把不可見和不確定案例記為待查。用 recheck.mjs 複核相鄰圖磚，不以門牌高度離群值調整樓層。人工筆記以框號為鍵，按實際批次順序交給 batch.py --record。不要改舊審查以放行新的資料。

正式接入試跑分成 replay.mjs 原始依賴、target.py 指定版本的 Worker、--viewer 實際套 patch 及 pinned.py compat 同鏡位複拍。新版須再檢查配色、遮擋、手工保護及站區替換。不要把 Worker 通過算成看過完整場景。公開對照頁更新後執行 npm run build 和 release/page.py，再看桌機與手機的圖。保持網站入口與部署由整合者處理。

交付前在 repo 根目錄執行 `python scripts/building-evidence/release/verify.py`，比較核准指紋、圖集與各批的審查記錄。保留整輪原始 WebGL 圖檔的環境另加 `--captures`。要輸出逐筆來源紀錄，在 recheck.mjs 既有框號參數後加 `--jsonl`。若 lab 服務中斷，先恢復同一版 lab 和資料，再以原框號與 --resume 補跑，檢查仍待審的個案。每一批都以 batch.py 當下的進度決定起點。

## 切換完整街區及道路暫緩

依 [LIVE.md](../../../../docs/building-evidence/LIVE.md) 在打包前核對 dev 的 reviewedRoofs、變更物件及 viewer 掛點。從 release/live/sites.json 選完整核准框，不能用鄰近中心替代。先 capture.py --resume 再逐對開圖，檢查原附屬結構、屋頂缺口、水塔和街廓，尤其檢查拖曳後來回切換是否跳動。照片一律需要重新查核指紋。publish.py 只寫 repo 展頁候選檔。跑 page.py、live/smoke.py、單元測試和 verify.py。未開放的互動頁不得留下失效連結，手機應能閱讀靜態對照。部署與合併交由整合者。

每批坡地複核另跑 release/road.mjs 框號清單，保留舊批次，按來源圖磚和道路中心線排查交集。若輪廓內有車道或來源缺失，先列 wall-road-hold.jsonl，不能靠把牆往下拉解決。檢查是否通廊、挑空或道路分層。可在鎖版 lab 用 pinned.py guarded f131 f150 重播排除衝突和重取景。blocked 不得改建築底邊，其餘牆腳仍為實驗。原批次的數字不能當作地圖核准數。

對疑似浮空的小樓，以來源 ID 追加測試，例如 `python scripts/building-evidence/release/pinned.py contact f346 14026486000329`。打開 work/evidence/contact/框號/來源ID/ 的四面近照，並讀 checkpoint.json 的 probe。clearance 為模型底邊減去原網格沿輪廓射線的最低交點。負值表示最低取樣點仍比底邊高。有限取樣不保證無細縫，不應自動移動建物。遇到坡面遮住背牆時，列待查地坪與地形精度。這項診斷只適用普通水平基座。

## 處理遮擋與生成後的道路偏差

在 repo 根目錄設 `B=scripts/building-evidence/release`。先依 [鎖版步驟](../../../../docs/building-evidence/BUILDING-REVIEW.md) 取得同版 lab。只對失敗的普通牆腳使用 `python "$B/pinned.py" rescue --frames "$NEXT"`。它會保留完整且相符的 checkpoint，單色牆腳以固定次序更換成對鏡位，記錄捨棄和採用的姿態。貼牆但有材質的畫面仍可能無效。若 detail 仍看不到，對有試作的普通單輪廓主棟追加 `python "$B/pinned.py" contact f327 14046937011651 --close`。看四面斜拍和四張最低點對照。沿輪廓射線有落差也可能完全遮住，幾何通過與目視通過分開記錄。

依 [道路複核](../../../../docs/building-evidence/ROAD-REVIEW.md) 先跑來源檢查，再用 road_pack.py --resume 讀鎖版 Worker 結果。對照 road_review.mjs --maps、road_sheet.py 和 road_queue.py。所有牆腳都要查，包含來源未命中者。僅在生成後命中者用 trace_roads.mjs 查裁切、簡化、取位各步驟，以及切換輪廓的影響。折線吻合只支援推論。不能把來源和生成包當成不同實測。保留舊批次，異動先審再更新四個道路紀錄檔。

執行 `python "$B/guard_review.py"` 取得待退回複驗的框。用 pinned.py guarded 加空白分隔的框號重播，再以 guard_review.py --sheets 加相同框號製作圖板。實際看圖並記錄遮擋、間隙與街廓，使用 guard_review.py --record 加筆記 JSON。重跑查剩餘框並執行 verify.py --captures。任何一側命中都保留原牆底，不能開放該框的未排除試作。展頁僅使用全框沒有道路暫緩的已審一般案例，經 exhibit.py 重拍後比對來源、鏡位、像素差與指紋，手選才用 publish_hills.py。此流程不更新正式地圖或地標。
