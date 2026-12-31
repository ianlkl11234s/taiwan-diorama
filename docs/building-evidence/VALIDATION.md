# 中遠景驗收

## 如何看圖

`work/evidence/runs/all/index.html` 可逐地點看原圖。左為 Before，右為 After。每個資料夾有 `top-before.png`、`top-after.png`、`angle-before.png`、`angle-after.png`、`far-before.png`、`far-after.png` 及六張並列的 sheet.jpg。每個視角的實際觀看紀錄、例外、改動數和圖像雜湊見 [visual-review.json](visual-review.json)。reviewed 僅代表已看過並有紀錄。部分場景的遠景沒有可見改善。

來源為 Chromium 實跑 web/gen/test.html 的生成 Worker 與 web/viewer.html，不是渲染替身。Vite 外掛在記憶體中保留原始內環、掛入候選幾何和量測。同一包經 viewer 的 structuredClone 分兩次載入。第一版使用相同打包與快取路徑但不呼叫 refine。WebGL 畫布 768 × 552、DPR 1、city、eco、時間 0.37、景深關閉、交通與自轉關閉、seed 20261211。俯視方位 172°、仰角 72°、距離 2.25 × KS，斜視 145°、45°、2.5 × KS，遠景 145°、30°、6.65 × KS。相機及目標點完整向量見 perf.json，前後不一致即報錯。等待 settled，逐圖檢查 WebGL 錯誤、曝光與相機，再人工檢查三對畫面。

## 12 框 × 3 視角 × 2 版本

座標為經度、緯度。校正欄只計在畫面實際套用的 roof-fit，程序欄是增加或調整屋面的物件數。未計入 400 框清冊。每個數字都是實驗模型中的變更。

|框名|中心|邊長 m|校正|程序|取景與觀察|
|---|---|---:|---:|---:|---|
|大稻埕 dadaocheng|121.51025, 25.0563|800|3|411|狹長街廓與大片屋頂對照。後段梯間較有層次|
|萬華 wanhua|121.49975, 25.0362|800|0|471|廟院與密集公寓。近景後排高樓頂部出框，遠景完整|
|三重 sanchong|121.4951, 25.0642|800|4|390|校園畔平行巷道。屋頂高低變化可辨|
|龜山 guishan|121.3272, 24.9891|1,000|6|201|住工交界。大跨屋面與七座退縮推估|
|竹科 hsinchu|121.0054, 24.776|1,100|1|64|大型廠房折面最易辨識，凹角未被補滿|
|七期 phase7|120.6419, 24.1624|1,000|1|60|歌劇院與高樓保護。天際線幾乎相同|
|鹿港 lukang|120.4326, 24.05665|800|1|294|斜街兩側緊密街屋，既有騎樓不變|
|竹山 zhushan|120.683, 23.7563|800|6|92|低層街區、兩處棚頂推估，保留空地|
|嘉義 chiayi|120.451, 23.4795|800|2|57|圓環與放射街道，只有局部屋面差別|
|成大 chengkung|120.2177, 22.9983|900|0|187|校舍與院落保護，改動主要在校外|
|前鎮 qianzhen|120.3172, 22.59366|1,000|5|102|前鎮高中站，西側街廓與開放地對照|
|三星 sanxing|121.6528, 24.6672|1,000|4|5|聚落銜接田地。沒有足夠農舍命中|

合計 33 筆幾何校正和 2,334 筆程序推估。程序分別為 1,406 透天、492 老公寓、347 既有騎樓戶、50 廠房、19 校舍、9 退縮塔身、7 山坡低屋、4 市場。沒有把屋面起伏當作真實樓層數。多數街屋新增的是後段屋頂量體，沒有改變道路、地塊或既有騎樓的實際平面。

## 試拍問題與回歸

1. 首輪大稻埕屋面量體重複過高。降低至種子值 < 0.58 的合格子集，排除水塔及已有加蓋，避免滿排新增。首輪遠景截斷改為拉遠及下調目標點，改等 settled 才拍。
2. 原前鎮 120.3057, 22.576 的框偏港區，三星 121.664, 24.669 的框以橋面為主。兩者更換中心重拍。退件組僅留 work/evidence/rejected，不納入比較。
3. 彰濱首輪右側綠屋頂上的平面設備變成斷列。原設備生成邏輯假設整片屋面位於最高點。改在實驗接線略過 refinement 上的平頂設備，再全數重建、重拍、查看，竹科與彰濱皆無破碎面板。現實是否有光電設備未知，未把圖面裝飾當證據。
4. 泛化框為烏來、斗六及彰濱。因彰濱揭露一項共用問題，修正後另加花蓮壽豐，保持烏來、斗六、壽豐三處未參與規則調整。烏來判到 89 個山坡低屋，斗六有 35 個老公寓量體與 4 處加蓋修剪，彰濱 26 個廠房折面，壽豐有 1 個農舍推估。這些為目視回歸，沒有實測分類準確率。
5. 額外實證框潭雅神綠園道附近，14014179050936 的 tc114 原內院恢復。Before 中央平面排兩列設備，After 中間露出地面，面積由 808.3 變 658.6 m²。另以實際套 patch 的 viewer 驗證原始資料包環數不變，見 [整合紀錄](integration.json)。

衛星輔助比對以 12 框原磚中心在框內、至少 150 m²、重心在面內且有一致分類的 2,934 筆為樣本，2,905 筆落於 WorldCover 建成區。竹科有 221 個建成分類格周邊約 30 m 內缺原磚輪廓，可能是道路、停車場、地表鋪面或缺棟。這是粗略線索，分類也參與現有生成，不可解讀為正確率。原始正射與街景的衍生使用未取得許可，本輪沒有新高解析度實景量測。

## 量測

[performance.csv](performance.csv) 是逐張原值，[benchmark.json](benchmark.json) 是 12 框與原三個保留框的分組中位數。下列兩欄各有 36 視角。建包在兩版間共用，載入時間從各自 iframe 導航到 settled 後讀取。每視角預熱一幀，再測一幀並用 readPixels 同步。GPU 記憶體用應用程式估值。

|量測|Before|After|
|---|---:|---:|
|Worker 建包 ms|2,123|2,123|
|viewer 載入 ms|13,922.6|13,706.7|
|候選計算 ms|0|134.4|
|建物頂點|93,491|97,366.5|
|建物 buffer bytes|5,834,595|6,070,960.5|
|畫面三角形|422,200|422,547|
|draw calls|87.5|87|
|幾何資源數|108|108|
|估計 GPU MiB|46.45|47.10|
|JS heap MiB|82.70|143.45|
|同步幀時間 ms|785.95|754.80|

同鏡頭配對後 draw calls 最大增量為 0，三角形差的中位數為 +1,325。建物 buffer 合計增 9.59%，單框最大增加 1,379,088 bytes。亮度差超過 12/255 的像素占比中位數在俯視 0.41%、斜視 0.64%、遠景 0.125%。差分用作定位，不能證明精度。批次合併與既有遠景 LOD 保住 draw calls，仍有新增幾何成本。

JS heap 的增幅值得追蹤。另用 `python scripts/building-evidence/review/heap.py` 將各版分別放進新 context，交換兩處的量測順序並請求垃圾回收。[補測](heap.json) 的竹科為 56.60 → 55.29 MiB，三重為 61.52 → 64.89 MiB。原序列可能包含前一頁尚未回收的物件。兩處補測不排除長時間使用的問題。軟繪、快取、GC、並行檢查及單幀變異使載入和幀時間不能當作加速證據，未量手機硬體。

## Skill 執行紀錄

專案以 `.agents/skills/taiwan-building-refinement/SKILL.md` 提供入口。此環境沒有 skill-creator。已讀取建立後的流程，依流程實跑，另用 YAML 解析器驗證 front matter、agents/openai.yaml 及預設 prompt。從新 session 可輸入 `$taiwan-building-refinement 查核鹿港老街的騎樓，逐對比較三個視角，保留 checkpoint`。若 session 已啟動才更新 repo，需讓該 session 重新載入 repo 的技能目錄。未另開 Cloud 或 Mac session 驗證自動發現。

|實際案例|命令參數，接在 python scripts/building-evidence/run.py 後|結果|
|---|---|---|
|A 單地點|`--place lukang --type arcade --visual`|鹿港 85 筆騎樓街屋上的量體，6 張圖。從 work/evidence/runs/arcade/index.html 看|
|B 跨區同類|`--frames guishan,hsinchu --type factory --visual`|龜山 20、竹科 30 筆廠房推估，共 12 張圖。另見 work/evidence/runs/factory/index.html|
|C 批次續跑|`--batch B12 --type row --limit 2`，再兩次 `--batch B12 --type row --resume`|分離的 row 目錄。8 框先完成 f105、f108，再完成 f110、f116、f118、f124、f143、f148，第三次 pending 0。QA 涵蓋整框，這組不拍圖|
|C 真中斷|`--all` 在 17 框中斷，再 `--all --resume`|初次續跑 pending 383。修正兩處例外後以新版本跑 f254、f376 再批跑 398，最終續跑 pending 0，含 1 個 partial|
|行政區與自選框|`--region 臺中市 --resume`，另跑兩處 --point|34 個既有登記框無需重跑。額外查臺中內環與壽豐站，各 6 張|
|研究及驗圖限定|`--research`、`--place lukang --type arcade --visual-only --resume`|來源探測見 research.json。已驗鹿港相同畫面不重拍。|

此分支的測試套件覆蓋 10 項幾何與檢查案例及 Python 選框、版本失效、Skill 結構。既有 verify_campuses、verify_settlements、verify_landmark_roofs、verify_lowroof、verify_vernacular、verify_rooftops、verify_height_review 均通過。原版建置與隔離 patch 建置成功。Vite 有既有 gate.js 非 module 警告。
