# 一般建物與坡地複驗

## 2027-01-01 第二批

以 769d89c 的 Worker 與原始審查程式鎖版，重算 400 框共 231 框有坡度警示，已審 12 框。從剩下的 219 框依警示數選取下 12 框，完成後待審 207 框。這是品質檢查進度，沒有更動正式 400 框精修表。五處地標由 C 維護，保護清單為總統府、中正紀念堂、臺北大巨蛋、桃園巨蛋、國父紀念館。此批只處理一般建物。

- [逐框判讀和指紋](hills-2.jsonl) 與 [統計](hills-2.json)。檢查 8,335 筆、延長 51 個不同來源 ID 的牆底，另保留 51 筆。恢復 3,884 個既有 RTIN 頂點。相對同一高程包的 15,536 個額外樣點平均絕對差由 0.450 降到 0.280 m，沒有樣點退步。未更改 DTM 或推論真實地基高度。
- 看完 WebGL 99 對主拍和 13 對補拍，合計 224 張。萬芳醫院站 748 原牆底與坡面最大間距 1.614 m。景美站 925 補拍前後仍無像素差異，609、972 受鄰牆遮擋，指南宮 191 被樹遮住。保留幾何診斷，不能把不可見的細微下延當作肉眼確認。主拍三角形總量 165,829,856 → 166,082,364，繪製 12,583 次不變。中遠景的整體構圖穩定。
- [來源複核](hills-2-checks.jsonl)。重讀 v7 相鄰圖磚，四筆接縫都有兩份相同的全域座標輪廓，沒有證據需要重拼。60 筆門牌和 56 筆細高疑點共 78 個 ID。萬芳醫院站 14055130012841 在來源為 26 層、83.2 m，80 m 內另有 26 棟面積大於 15 m² 的鄰房，中間順位高度 12.8 m。缺樓層及落點獨立證據，保留原高。58 筆重疊、18 筆道路和 12 筆間距警示未做拆除或重排。

## 重跑與續批

從 repo 根目錄使用 [原始環境](README.md#開始使用)。需要完整 Git 歷史的 769d89c 以及相同版本的資料。pinned.py 在 work/ 以 git archive 展開基底、共享本機圖磚與工作成果，保留新版 web/。已有該版 lab 時加 --running。初次執行需用 pinned.py audit --all --resume 取得稽核快取。

```sh
B=scripts/building-evidence/release
NEXT=$(python "$B/batch.py")
python "$B/pinned.py" relief --frames "$NEXT" --jobs 2 --resume
python "$B/batch.py" --sheets
node "$B/recheck.mjs" "$NEXT" > work/evidence/recheck.json
```

逐對看 work/evidence/relief/框號/compare-*.jpg。遮擋時以同一 lab 執行 `python "$B/pinned.py" detail f173,925,972`，再打開 work/evidence/wall-review/ 的補拍。用本批順序建立框號對人工觀察的 JSON，執行 `python "$B/batch.py" --batch 3 --record work/evidence/notes.json`。批號不可重用，重拍需作廢舊審查。舊版 relief-priority.csv 為基底，續批僅扣除有版本、審圖記錄的框。圖磚或正式生成器不同時另行回歸。

## 整合界線

所有坡面和牆底試作、6 筆鄰棟試切、1 筆保留案、未核實門牌、地標和既有風格實驗均不在一般建築核准清單中。網站仍依 [原始授權](SOURCES.md) 限非商業。不得上傳原始資料或將模型示意宣稱為測量。

## 網站與接入

**目前 dev** 已由 #42 將核准流程接入，符合條件時預設啟用，viewer 參數 `approvedRoofs=0` 可停用。請勿重套舊 patch。靜態對照頁擴至十處，選用完整街區預覽需要 [額外建置步驟](LIVE.md)。

### 歷史回歸基準（接入前）

- `public/building-review/` 經 Vite 複製到 `/building-review/`。用 `npm run build && python scripts/building-evidence/release/page.py` 驗收。四地、三鏡位、兩版共 24 張 lossless WebP 為原模型同鏡位的 960×720 重拍，約 9.6 MiB，切換時只解碼當前一對，另有各地預覽。沒有公開圖磚、原始航照或未核實的地標。檢查過 1366、390、320 像素，包含按鍵、滑桿、換地點和網址重載。頁面直接用相對路徑，整合者可在 web/ 的選單加 `<a href="../building-review/">坡地建築對照</a>`。並未變動首頁或部署。
- 要重拍，先按上面步驟重建第二批 relief viewer 及 4379 lab，在目前 repo 根目錄執行 `python scripts/building-evidence/release/exhibit.py`。新圖留在 work/evidence/exhibit/。核對 checkpoint、小圖和坡地牆底清單後再審大圖。不同的圖磚、WebGL 環境或舊圖指紋不能延用審查。腳本依賴固定版 Vite 的輸出，尺寸不符就會停止。
- [選用接入 patch](approved-roofs.patch) 只給整合者套用於 web/main.js。先用 `git apply --check docs/building-evidence/approved-roofs.patch`。只有在 HTTPS 或 localhost、**viewer iframe** 網址加上 `approvedRoofs=1`、genPack 未裁切且符合完整審查範圍時才啟用。預設關閉。需相同輸入與種子 20261211。不能假定地圖上任意一框都會套用。掛接前已有 structuredClone。先記錄附屬屋與母棟參照，等聚落、街屋、斜屋頂及水塔落定後重新算交集，驗證水塔淨距、手工保護、頂點與每筆 SHA-256，再一次替換 viewer 副本的屋頂物件。BuildingPicker 原本排除附屬屋。未通過、載入失敗或關掉參數時不套用。演算法只收短程序化 roof_add，保留母棟平面和高程。這不是實際屋頂測量或房屋拆除。
- 188 框 429 筆是 PR #27 的舊核准集，並未增加核准數。核准表只含中心、尺寸、母棟 ID、指紋及收尖開關，排除所有 7 筆衝突。用下列方式驗證。新版 Worker 測試需先開啟舊版 lab 提供相同的本機圖磚與 DEM。target.py 只從目標 commit 取 web 和必要資料到 work/evidence/target，實際套 patch 並編譯，用該版本 Worker，沒有接入額外的選用路燈檔。只跑 Worker 可驗證來源，完整場景另用 --viewer 驗證替換後落點。--resume 限相同本機資料，更新資料要移除該參數。

```sh
B=scripts/building-evidence/release
python "$B/pinned.py" restore
node "$B/manifest.mjs"
git diff --exit-code -- "$B/approved.json"
node "$B/replay.mjs"
python "$B/target.py" --rev e03b974 --resume
python "$B/target.py" --rev e03b974 --frames f001,f064 --viewer
python "$B/pinned.py" compat --rev 6cefa01 --frames f001,f064,f103,f152,f275,f321,f373 --running --resume
python "$B/proof.py" 6cefa01
```

## 完整場景相容性

用 6cefa01 的 viewer 及凍結的原建包器。在 After 重建建物批次時，舊版審查程式漏掉新版街區配色，造成黑色建築。已補回同一 paintDistrict 和條件式 arcadeFrames，檢查幾何屬性一致後重拍。查看 work/evidence/integration/6cefa01…/work/evidence/scene/pairs-*.jpg 共 61 對。松山站街角、草悟道設備旁凹口、大甲斜邊、豐原狹縫、四維國小屋頂轉折、樂成宮周邊街屋及磺溪書院周邊淺色屋面均恢復配色，中遠景保留城市輪廓。這七框含 27 筆核准與 6 筆隔離試切。草悟道、豐原、四維國小、樂成宮部分試切鏡位看不出變化，另看剖面。大甲另有一次既有程序斜頂保護性略過。試切不列入公開模組。

取 e03b974 的新版建包器與 viewer，在隔離目錄實際套用 patch，松山站 1 筆、草悟道 7 筆均於原流程生效，已查看兩張完整畫面。沒有把局部的視覺結果外推至全臺。所有原始畫面留在 work/。

## 2027-01-01 第三批

[12 框判讀](hills-3.jsonl) 與 [統計](hills-3.json)。新北坪林、臺中霧峰、新竹內灣、和平島、觀音山、二沙灣、關子嶺、清水、草嶺、北投、茂林和牡丹。13,260 筆受檢，隔離試作 108 處牆底，保留 51 筆。地形補回 3,321 個頂點，相對原高程包另取 13,284 點的平均絕對差由 0.433 降為 0.259 m。這是改善顯示網格的誤差，並未提高來源解析度。和平島 329 牆底原間隙約 1.57 m。清水老街一框有 75 個牆底調整，逐一拍攝。

主拍 156 對及補拍 12 對，共 336 張。朝陽科大 557、691，清水 3814、4377、5962 及北投 844、852 仍無法從畫面充分確認。補拍雖有幾組像素不同，實際看到的是前景或紋理干涉，留待複查。主拍三角形總數 226,618,966 → 227,074,222，繪製次數同為 19,651，建物及地形索引等受測 buffer 合計 83,197,383 → 83,277,087 bytes。每框共用載入時間中位數 10.77 秒，未分開計時。斜視與遠景的同步讀回中位數 651 → 611 ms，軟體繪圖有波動，不能當成加速結論。

[152 筆來源複查](hills-3-checks.jsonl) 包含觀音山兩個疑似接縫，各有兩份相符的完整輪廓。其餘 150 筆保留，其中 32 筆門牌、24 筆細高問題共 41 個不同 ID，另有 74 筆重疊、19 筆道路、1 筆間距。北投 14051032034913 是 v4_permit，圖磚標記 27 層、86.4 m，附近 43 筆對照高度中位數為 9.5 m，沒有將離群當誤植。尚未取得同期外部證據。第三批後還有 195 框。下批順序用 batch.py 取得，記錄批號改用 4。產生同格式來源記錄可用 `node scripts/building-evidence/release/recheck.mjs "$NEXT" --jsonl`。

### 跨版本複驗與中斷恢復

[核准記錄](release-regression.json) 包含新版建包器逐框比對及圖片指紋。e03b974 的建包器與 188 框核准清單已實際重播，全數 429 筆相符。只有兩框另在此版本實際掛入 viewer，與前述七框同鏡位複驗分開計數。測試用本機圖磚服務曾停止，重啟同一版 lab 再用 --resume，完整場景第三批只剩牡丹老街需重跑，建包器按已通過框號接續。e03b974 到 e5c3562 的 web/ 沒有差異。

```sh
python scripts/building-evidence/release/verify.py
# 只有保留同一輪原始快取的工作區才能逐張驗證
python scripts/building-evidence/release/verify.py --captures
```

上述檢查會核對兩批審查記錄、牆腳對照張數、核准清單、選用 patch、網頁資產、實際建包器套用計數及附加輸出的指紋。重拍出現不同像素需人工重看，不能直接更新指紋。隔離試作不能與已核准屋頂數相加。

## 2027-01-01 第四批

[12 框判讀](hills-4.jsonl)、[數據](hills-4.json) 和 [179 筆來源複核](hills-4-checks.jsonl)。9,429 筆受檢，隔離版 94 處牆底下延、34 筆保留，沒有修改樓高或來源圖磚。補回 3,438 個坡面頂點，13,752 個額外樣點的平均絕對差從 0.411 降到 0.246 m，均以原包高程為準。碧潭 254 的最大間隙由原網格 2.58 m 變為地形細化後的 2.82 m，才依新坡面延伸牆腳。僅補地形可能使原有牆底更懸空，必須同時檢查兩者。牆底試作不代表真實基礎結構。

共查看主拍 142 對及八卦山周邊補拍 8 對。119、1726 兩對補拍沒有像素差，1271、3837、1820 缺乏足夠視野。748 附近路緣折角只登錄，不移動道路。179 筆來源複核中兩筆接縫為相同圖形，其他 177 筆保留。含碧潭 14051034012954 的門牌推估 31 層、99.2 m，即使附近 29 筆中位數為 12.8 m，也沒有專屬樓高證據可逕改。主拍 draw calls 維持 15,813，三角形合計 203,012,109 → 203,340,241。坡地佇列餘 183 框。

## 2027-01-01 第五批

[12 框判讀](hills-5.jsonl)、[統計](hills-5.json)、[157 筆來源複核](hills-5-checks.jsonl)。12,033 筆受檢，98 處牆底試調、15 筆保護。4,239 個坡面頂點補回後，同包 16,956 個額外樣點的平均絕對差由 0.393 降到 0.217 m。逐對檢視 292 張主拍和 30 張補拍。主拍三角形 220,208,169 → 220,574,161，繪製共 19,226 次不變，角度與遠景計時中位數 449 → 470 ms。4 筆接縫複本一致，153 筆其他警示保留。坡地佇列餘 171 框。

### 道路覆核和退回試作

屏東臺灣原住民文化園區框的 391 號長樓下延牆腳後，斜視仍見道路穿過。從圖磚 v7 的 14010102004714 和 OSM 699163242 重算，道路中心線有 7.66 m 在輪廓內。這可能是挑空或通廊，不足以刪建物或改路。新增逐線段交點檢查，排除明確的高架、地下、庭院、擦邊與貼牆。分片或複本保留同一來源配對中最長的一次觀察，不把長度當成跨磚總長。沒有覆蓋道路寬度、無標記高差或圖磚本身的誤差。

第 2 至 5 批共 351 筆試調全數重查，86 筆列入[道路待查](wall-road-hold.jsonl)，其他 265 筆仍只屬隔離實驗。四處公開坡地對照未命中。原始試作紀錄保留以重現問題。[退回及重取景複驗](guard-review.json) 另錄 7 對圖。屏東 391 不再下延，牆底近照前後完全相同，原有間隙與穿越仍待外部證據。南庄框將兩張廣角構圖中心移入框內，重新檢視後空白消失，沒有移動場景。

```sh
B=scripts/building-evidence/release
FRAMES=$(python -c 'import json;print(",".join(json.loads(r)["site"]["name"] for n in (2,3,4,5) for r in open(f"docs/building-evidence/hills-{n}.jsonl")))')
node "$B/road.mjs" "$FRAMES" >work/evidence/road-candidates.jsonl
diff docs/building-evidence/wall-road-hold.jsonl work/evidence/road-candidates.jsonl
# 先確認有 769d89c 版 lab 監聽 4379
python "$B/pinned.py" guarded f131 f150
python "$B/verify.py" --captures
```

guarded 只重播已標記的道路暫緩框或無牆底試作的地形框，重建時核對原始物件、底邊和屋頂。其他受遮蔽、臨邊或未核實的試作一律不進入地圖。完整場景屋頂切換及獨立展頁見 [LIVE.md](LIVE.md)。
