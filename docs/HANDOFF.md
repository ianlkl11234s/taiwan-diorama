# 接手入口｜某處 SOMEWHERE

## P76 全臺 64 景巡檢（本機，未部署）

- 開 `work/landscape/p76/index.html`，逐景看 P75 與 P76 的 45° 斜視及北向俯視。相同位置、日照及 1.6 km 方框，各版使用自動主題。衛星差異與數據在 `work/landscape/satellite/final76/`。生成依據見 [資料來源](../data/SOURCE.md)。
- 南竿、綠島等粗地形區加入高程補片，無樹冠涵蓋時依連續林地推估樹群。日月潭等大型水面改依岸距分色，松山機場等混合場景調整自動主題。布袋海側排除推估池面，低地須有晴空支持且連海才補海色。
- 28 處同網格水體 IoU 合併 84.77% → 84.81%，逐區平均 76.46% → 76.80%，達 75% 由 19 增至 20。舊 24 處平均 75.07% → 75.43%，新增大安海岸、東港沿海、鵝鑾鼻、桃園永安漁港平均 84.75% → 85.04%。標為保留組的 12 處平均僅 69.49%，已看過畫面。其餘 36 處只做視覺與生成檢查。水陸重疊不能驗證魚塭類別或推估樹位。
- 小琉球 69.39% → 76.35%。高雄港、布袋、安平、林邊、大安下降 0.04–0.15 個百分點，比較器回傳 1。後續核對林邊堤內碎點、東港池內孔洞、大安灘地折角。布袋有效觀測僅 22.4%。
- 本機獨立建包後以無頭 Chrome 跑 pre76 + extra76 對 post76（各 77 次），最後海側調整重跑 coast76（21 處 26 次），生成失敗為零。base76 合併舊版，final76 取 coast76 和其餘 43 處 post76。已驗 128 組對照圖、篩選、滑桿、390 px 排版，未測手機實機。

## P75 河道與魚塭分色（本機，未部署）

- `work/landscape/p75/index.html` 為七股同鏡位局部對照。三個原本只靠田園材質判水的斑塊，位於河道向量外約 11–16 m，現在由相連感潮面呈現。P74 的水陸 IoU 無法區別水體類型。
- 田園圖層最後扣除已標示的河流、溪流、潮汐水道及運河。感潮河道外側 40 m 內只從同水位向四鄰延伸，限晴空且水面支持度至少 0.91、高於水面不超過 1.5 m 的顯示地形。保留島洞並阻擋道路、建物與其他已測繪水體。延伸區採 0.65 m 示意水深，來源 DEM 不變。
- 無頭 Chrome 實跑 6 處 1.6 km 方框與七股 1 km 圓框、2.4 km 方框。見 `work/landscape/satellite/review75/index.html`。對照 paired74，七股 82.76% → 82.77%，台江 79.46% → 79.50%，安南 81.00% → 80.94%，淡水、林邊、高雄港持平。比較器因安南下降回傳 1。這輪沒有重跑其餘 18 處。

## P74 跨期水岸與共用池埂（本機，未部署）

- 開 `work/landscape/p74/index.html` 拖曳比較 P73（15bb579）與本輪 24 處日間模型。每處有北向俯視和 45° 全景。`work/landscape/satellite/paired74/index.html` 顯示衛星差異，原始數據見同目錄 scores.json、summary.json。基準重建為 pre74，全部遮罩與 patrol73 一致，patrol60 未覆寫。
- 固定 1.6 km 方框，沿用原 2026 年多期 NDWI 觀測和有效格。合併水體 IoU 67.47% → 84.27%，逐區平均 56.52% → 75.0711%。達 75% 的地點由 9 增至 16 處。21 升、3 持平、0 降。嘉義東石 47.34% → 76.75%、臺南七股養殖區 64.52% → 82.76%、臺南安南魚塭 44.24% → 81.00%、屏東林邊 36.46% → 80.32%、雲林口湖 62.76% → 75.12%、高雄永安 39.34% → 65.86%、曾文溪口 14.40% → 72.38%。
- 原列保留組 8 處合併 88.46%，逐區平均 60.59%。這些地點歷次皆曾看過，且本輪檢查過港池退步，後續盲測要換全新樣區。布袋有效觀測僅約 22%，四湖僅 43 格參考水面，仍為零命中。不可將以上數據外推為全台地景準確率。
- 瀏覽器以本機無頭 Chrome 驗證。全組 final74 後依受影響圖層重拍 11 處海岸（port74），再重拍全部 8 處補池（shared74）。paired74 依補池、海岸、其餘順序取最後影像與遮罩。另在海岸與共用池埂最後調整前完成省電模式 6 組（eco74），含圓形、小框、大框與城鄉山地。無實機手機效能結論。
- 生成用 2021 分類、2025 晴空影像和 OSM，詳 [資料來源](../data/SOURCE.md)。下一步優先調查大肚溪口、四湖的稀疏水體及永安的季節差異。保留岸線可讀性，不用測試影像回填模型。

## P73 養殖低地與水面增減（本機，未發布）

- 開 `work/landscape/p73/index.html` 看 15 地點、18 選框的日間北向與 45° 全景，每張都有 P72（4a6f14d）與 P73 實際生成圖。全臺報告在 `work/landscape/satellite/patrol73/index.html`，選 Sentinel 後勾「顯示前後水面變化」可定位每類修正與新增錯誤。原始數據為同目錄 scores.json。重跑步驟見 [資料來源](../data/SOURCE.md)。
- 永安與林邊改列調參組。新保留樣區為佳冬、學甲、四湖，各有三期獨立觀測。Chrome 無視窗實跑 60 處 72 組（含圓、多邊形）無失敗，見 `work/landscape/p73/models.json`。另試永安及東石各 0.8 與 3 km 省電模式，4 組均正常載入；不是手機效能量測。
- 24 處 1.6 km 方框共用同日期和網格，P72 基準在 paired73（pre73 15 處和 pre73extra 9 處），其餘 36 處無獨立參考。IoU 7 升、17 持平、0 降。佳冬、學甲、四湖均持平；四湖有效格中僅 43 格判水，IoU 為 0，不可據此聲稱全臺準確。變動共移除 4,025 格誤判、補回 134 格漏判，新增 96 格誤判與 29 格漏判，另 79 格無有效觀測。
- 東石 39.07% → 47.34%，林邊 36.03% → 36.46%。東石先以鄰近三口池及單類穩定陸地測得 44.03%，再允許相連的多種陸地分類並限制實際距離。永安 38.90% → 39.34%，口湖 62.72% → 62.76%，七股 64.44% → 64.52%，曾文溪口 14.22% → 14.40%，台江 65.37% → 65.67%。窄池保留池埂與水面，但永安尚低於 P71 的 39.72%。
- 下一步先對照東石、林邊的實際海岸和河道外框，再查小琉球及河口。避免用更寬鬆的土地門檻繼續向潮間帶擴張。現有地形、水面和池埂只供模型示意。

## P72 跨區地景自適應（本機，未部署）

- 開啟 `work/landscape/p72/index.html` 可拖曳比較 24 處、37 組同鏡位實際模型。舊版 af93800 的基準在 `work/landscape/satellite/pre72`，新版在 `review72`。森林邊緣調整後重拍阿里山、坪林、太平山共五組，確認水面與參考網格相同。另以 `--multi-scale` 對冬山、東石、阿里山、坪林、安平執行 1 km 圓、1.6 km 方及 2.4 km 方，15/15 通過，詳 `work/landscape/p72/variants.json`。樣區庫增至 57 處、21 處具 Sentinel 參考；未全跑 171 種組合。
- **分池**　移除整框依漁電標籤選擇矩形或多邊形的分支。分池跟隨連通形狀、局部鄰池統計與道路。東石、林邊大量池塘在海面連通時被吃掉，新增小池密集區低地保護。仍可見局部淹沒。北門缺少足夠的候選區，沒有直接畫滿魚塭。
- **跨景觀**　冬山原本無田園圖層，依三種尺度分別讀到 6、45、126 筆田界。調整田間障礙、窄果園植栽與遠景行列、林緣樹冠和港池水色。WorldCover 田區一致性在池上增加 0.06 個百分點，金沙減少 0.17、芳苑減少 0.12，不能當成獨立真值。未改動實際建物高度。
- **已知退步**　`work/landscape/satellite/review72/index.html` 含本輪 24 處的分數與 14 處獨立水面比對。4 升、8 持平、2 降。台江 40.71% → 65.37%，曾文溪口 12.57% → 14.22%，東石 37.90% → 39.07%，林邊 35.68% → 36.03%。口湖僅模型判水增加 3 格，62.73% → 62.72%。永安命中少 111 格、誤判少 27 格，39.72% → 38.90%。比較器按設計回傳 1，未改動退步門檻。芳苑、永安、林邊為本輪新增保留樣區，未根據其結果回調。芳苑 1.6 km 方框主要為農田、水面 IoU 僅 0.24%，需核對水田光譜與時期。下一輪優先處理低地海水連通及密集小池間的池埂占比。效能數字請勿沿用 P70 作新版實測。
- 重跑方式與來源見 [data/SOURCE.md](../data/SOURCE.md)。本輪測試以 Chrome headless 執行。圖像比較頁與衛星成果皆留在本機忽略目錄。

## P71 七股分池修正（本機）

`work/landscape/p70/pond71.html` 可拖曳比較 P70 與本版，預設七股全景。原本方磚狀的推估池改依連通水域切分，共用池埂與漸淡草帶。七股推估池由 302 面減為 169 面。初試 IoU 67.17% 但岸邊鋸齒明顯；採用平順版 64.44%（前版 60.27%）。漏判 5,895 → 4,805 格，僅模型判水 2,262 → 2,624 格，最大連續漏判 6.56 → 7.33 公頃。布袋、安南持平。此次只重跑三處，見 `work/landscape/satellite/shore71c/index.html`，下列全臺與效能數字為前版。

## 2026-12-15 P61–P70 地景品質（僅本機，未部署）

先開 `work/landscape/p70/index.html` 拖曳對照 21 組、65 個鏡位／光照選項，或開 `work/landscape/satellite/final70/index.html` 查看全區排名與前後表。資料檔為同目錄 `scores.json`。本機 HTML 直接用瀏覽器開啟即可，圖片須保留相對路徑。所有產物在忽略目錄，不隨網站發布。重跑見 [資料來源](../data/SOURCE.md)。

| 階段 | 目視與校驗結果 |
|---|---|
| P61 3f03e16 | 七股基準田園未觸發。第一次依原始坡度欄位篩選失效，公開圖磚未提供該欄。改用高程與連續水格後，179 面集中南側，五期 IoU 22.48% → 35.47%。 |
| P62 a737ded | 改為先分大片再補邊，調整支路方向、水色與乾岸。初試 60.41% 過於方整，選用長短池較自然的 60.27%。推估 302 面，最大連續漏判 38.18 → 6.56 公頃。漏判 14,055 → 5,895 格，但僅模型判水 478 → 2,262 格，分池方向仍偏整齊。 |
| P63 c746875 | 池上混合作物增加低頻色差，金黃稻浪降低閃光並同步葉片速度。297 筆田區，WorldCover 田區 IoU 83.00% 持平。 |
| P64 2237256 | 玉井果園減少重複圓點感，坪林沿坡茶行加深。沿用 88 棵果樹、63 株茶的近景實例，芒果是鄉鎮推估。 |
| P65 6ab92d6 | 農村低樓牆腳不再沿用 14 m 衰減，板屋面依距離顯色。池上、安南、信義對照，保留高度與幾何。沒有逐棟核實基礎與樓高。 |
| P66 0fceeb5 | 阿里山與坪林依成熟度、地勢調整樹冠寬度與顏色，阿里山稜線較連續。未補樹點，未獨立核實林型與山屋。 |
| P67 beda977 | 查看安平、馬公、福隆、淡水、龜山島與綠島海岸。港池與淺水著色過渡較柔和，安平深色斷面與綠島西北岸留白仍在。 |
| P68 c352aa4 | 松山補回跑道與滑行道材質，既有光電場加裁切板列。白色建築輪廓仍可能遮住部分場地。 |
| P69 6f3c4ae | 51 個 1.6 km 方框，另跑 11 個圓形或多邊形，含 1.0、2.4 km 及放大鏡位。62/62 通過模型與 WebGL 檢查。 |
| P70 | 加入光影與田園耗時計錄、同頁換點與本機 Range 測試。詳見下表。 |

**比對界線**　原始 `patrol60` 未變。P69 的 `work/landscape/p70/models69.json` 為初次 62 組實跑，當時標記 34 處保留。松山參與目視調整，另兩處於首次比對後用來檢查岸緣，最終 `plan-final.json` 與 final70 報告改列 20 處調參、31 處保留。初巡曾文溪口額外誤判 2 格，12.57% → 12.56%。藍色通道同時控制岸緣覆蓋，於是將水色和乾岸變動限於含混合候選的批次。重跑全部四個有補池的樣區，其他 47 處沿用初巡遮罩。台江濕地微幅增益也隨之撤回。15 處 Sentinel 水體為七股提高、14 處持平，布袋只有 22.4% 可比較。36 處無獨立水面參考。WorldCover 僅七股與布袋水體改變，布袋 73.79% → 73.91%，三處有田區分數者持平。獨立觀測僅驗水體；其他類別為座標、數量與目視檢查。

**效能**　`work/landscape/p70/perf/settled/report.json`，Chrome headless、Apple M3 Metal，三地各一輪，時間為毫秒。首幀指外層 loaded 且 viewer 已畫出一幀，光影指第一批開始至最後一次 compileAsync 完成，田園工作與首幀可重疊。較早的 perf/final 圖在淡入前拍攝，請使用 settled。

| 模式與地點 | 建包 | 首幀 | 光影預熱 | 田園 | 長任務 | GPU 估算 MB |
|---|---:|---:|---:|---:|---:|---:|
| 桌機 信義 |2491|3091|559|—|4|116.3|
| 桌機 七股 |1069|1585|179|1544|3|102.3|
| 桌機 阿里山 |1087|1677|178|—|3|105.0|
| 代理 信義 |2390|3977|193|—|5|49.8|
| 代理 七股 |928|2297|228|1470|5|35.8|
| 代理 阿里山 |1197|2632|350|—|7|38.5|

兩組繞行皆約 60 FPS，p99 幀時 16.8 ms。390×844、CPU 降速 4 倍仍使用主機 GPU，未實測手機耗電、持續散熱或低階 GPU。信義 → 七股 → 阿里山 → 信義，兩組各觀察到三次舊 context 遺失，快取最多兩包，強制 GC 後回到信義的 JS heap 約 60 MB。不能據此保證長時間無洩漏。一般瀏覽每組觀察 105 次 PMTiles 206，83 次帶 CF-Cache-Status HIT，包含本機圖磚，不能當作全站 CDN 命中率。隔離本機 6 人各 6 次 1 KiB Range，36/36 回 206，整批每人 p95 34 ms。未對正式站或第三方壓測。

**下一輪**　先查小琉球選框 0%（僅衛星水面 1,142 格，最大連續 10 公頃），核對岸線、DEM 與潮位。大肚溪口 12.12%、曾文溪口 12.57% 需查濁水與灘地。安南 44.24% 主要是模型多判水，七股應優先補足可公開的光電外框，避免再擴大誤判。下一輪使用這些樣區時另留新保留組。

## 2026-12-15 港灣、茶園與巡檢 P58–P60（本機，尚未發布）

- P58 在微縮街景的地景面板啟用時，岸距圖的 B 通道記錄濕地、A 通道記錄港池外的開放程度。水面覆蓋與深度未改。安平港口交界仍能看出模型底部的深度落差。
- P59 果園與茶園依地塊中心坡向排列，坡度小於 1.5% 保留地塊長軸。茶行依高程彎曲，每條最多 96 段、橫移最多 1.5 m。大果園樹冠烘入地表貼圖。坪林 5 個地塊、63 個茶株實例，玉井 4 個地塊、88 棵果樹實例。玉井芒果為鄉鎮推估。
- P60 本機無視窗 Chrome 跑完 26 處。與 review57 可比較的 25 處 WorldCover 水體與田區分數一致，7 處可比的 Sentinel 水體分數未下降。遮罩分數不檢驗波紋或植栽外觀。七股為首次建立基線。未做線上、耗電或多人測試。
- 優先複查七股（120.099, 23.117）。五期 NDWI 可用 24,738 / 25,600 格，水面 IoU 22.48%。最大連續漏判候選 38.18 公頃，位於西北側。2026-11-30 真彩影像可見多個分池。來源 detect_id 243、266 等涵蓋大塊區域且 solar_symbiotic 為真，現行補池排除。須取得更細的光電外框與水體證據再局部切分。其次為安平 8.03 公頃。布袋僅約 22% 有效，另列局部樣區。
- 本機 `work/landscape/satellite/pondqa/review60.html` 提供五處同鏡位前後對照，`pondqa/qigu.html` 可拖曳比較，`patrol60/index.html` 列出八處多期水面差異。已用背景 Chrome 驗證切換與讀圖，成果留在忽略目錄。重跑步驟見 [資料來源](../data/SOURCE.md)。

## 2026-12-15 魚塭、聚落與色彩 P55–P57（本機，尚未發布）

- P55 以海岸內側及養殖區限制低地誤判。布袋 1.6 km 樣區（120.167, 23.392）有 70 面鄰池採用示意水色，另有 15 面推估補池。最後排除兩面孤立補池。初版 2% 門檻讓安平少判 17 格水面，改成 10% 後安平恢復。南側濕地和港池水色仍有落差。
- P56 稀疏鄰棟規則以合成案例驗證，未在這次檢查的四個農漁樣區找到新增標記。池上低樓 127 棟符合區域材質條件，其中 11 棟有長形屋頂板紋條件，店面優先。P57 色表隨 viewer 建置，主程式 gzip 約增加 12 KiB，不另取影像。詳見 [資料來源](../data/SOURCE.md)。
- 無視窗 Chrome 巡檢 25 處，最後重跑布袋、安南、福隆與安平，合併其餘 21 處初跑結果。以 `COVER_BASELINE=pre55 node scripts/verify/compare_cover.mjs --score review57` 重算。四處 Sentinel 水面 IoU 分別為 74.13% → 79.22%、44.24% → 44.24%、93.59% → 93.59%、86.74% → 86.74%。布袋用 `python3 scripts/verify/verify_sentinel_water.py --site budai 120.167 23.392 --dates 5`，有效 5,731 / 25,600 格。WorldCover 布袋水面 63.36% → 73.79%，分類亦參與生成，不能當獨立驗證。可比較的農田分數不變。
- 本機成果位於 `work/landscape/satellite/review57/index.html` 和 `work/landscape/satellite/pondqa/budai.html`，未納入產品。未做正式站、多人或耗電測試。

## 2026-12-15 魚塭 P53–P54（本機，尚未發布）

- P53 保留原始水體、道路與建築。只調整兩池間的外推，依 WorldCover 鄰近水面支持度平滑縮短延伸距離，未分類沿用幾何規則。無田作處借用田向通道畫乾岸草帶，不加 GPU 貼圖。另調整鄰池間水色、天空反射與濕岸。
- P54 以 `checked` 為基準，無視窗重跑 24 處，`work/landscape/satellite/ponds/index.html` 可切換資料來源。田區分數都沒變。主要水面檢查福隆、安平持平，安南五期 NDWI 有效 18,633 格，重疊率 42.59% → 44.24%，僅模型判水從 5,997 降至 5,594 格，其中基礎水體 4,146 格、田園補景 1,448 格。僅衛星判水 172 → 173 格。相同五期 MNDWI 有效 18,150 格，38.72% → 40.22%。兩種指數共用觀測日，不能視為兩套現地真值。
- `work/landscape/satellite/pondqa/compare.html` 為 2026-11-30 Sentinel-2 TCI 與北向俯視模型的本機對照。池心和岸線仍有差異，尤其北側空地。安南、安南南側、池上另比對前後資料，基礎水體遮罩、原始水面、建築與道路相同。未新增未經證實的魚塭。

## 2026-12-15 衛星比對 P44–P52（本機，尚未發布）

- [來源與重建流程](../data/SOURCE.md)。地景圖磚已加入海側候選範圍，另附約 5.2 MiB 的歷史分類檔。24 處本機 Chrome 無視窗生成均完成，WorldCover 請求皆回傳 206，每個選區的分類回應本體合計中位數約 32 KiB、最大約 68 KiB。手動攔截福隆分類圖磚後仍可生成且保留 21 筆地景。未驗證正式 CDN、耗電或多人壓測。
- 巡檢成果在本機 `work/landscape/satellite/checked/index.html`。24 處都有目前地表，12 處有調整前對照。基線已包含分塊衛星魚塭交集聯集和原福隆修正，未啟用本次海港、田區與池岸的分類輔助。比較範圍固定 1.6 km 方形，分數為有效格交集除以聯集。
- Sentinel-2 水面對照使用福隆 2 期（92.48% → 93.59%）、安平 2 期（60.46% → 86.74%）、安南 5 期（42.46% → 42.59%）。安南第一輪放寬池岸讓獨立比對變差，已收回。仍有 5,997 格僅模型顯示水，須再核對池況與潮差，不能由 NDWI 直接判定廢池。池上農田與 WorldCover 一致性 81.72% → 83.00%。這些是調參樣區，不能推及全臺準確率。
- 高雄港、安南、馬公各一筆建築中心落在歷史穩定水面，保留建築供複查。尚未驗證紅色屋頂、浮動光電或單株作物等細節。地物衝突範例可查 `scores.json` 內的 `audit.examples`。

## 2026-12-15 地方景觀 P33–P43（本機，尚未發布）

- 內附 `data/landscape.pmtiles`。圖資、重建與海岸修正限制見 [來源紀錄](../data/SOURCE.md)。新增圖層隨 Vite 打包，正式站仍沿用下方版本。
- Chrome 有視窗巡檢 24 個 1.6 km 選區全部通過，含原 16 處與東勢、玉井、坪林、福隆、光電場、淡水、安平、松山機場。單次依序生成的就緒時間中位數約 2.91 秒，最長 3.77 秒。未做多人壓測。福隆另測點選標籤、採樣日期及 390 × 844 視窗，玉井測圖資模式、節能與關閉。
- 例行驗收預設無視窗。執行 `node scripts/verify/verify_taiwan_samples.mjs --models http://127.0.0.1:4417`，網址換成當前預覽站。報告記錄 Chrome 版本、headless 與每個樣區的 WebGL renderer。福隆、玉井無視窗抽測均通過，回報 Apple M3 Metal。不要把不同模式或不同渲染器的時間直接當成效能升降。
- 需要前景操作或能耗量測時才安排有視窗測試。Playwright 驗收可指定 `DIORAMA_HEADED=1`。專用 `scripts/perf_bench.sh` 與 `scripts/experiments/bench-crowd-mac.py` 保留有視窗實測方式，會打開 Chrome。

## 2026-12-15 正式版與收尾

`taiwan-diorama` 的 `main` 已發布 [d6cee31](https://github.com/ianlkl11234s/taiwan-diorama/commit/d6cee311a5f6d5630c8549a6a6fd9fce5a3fd69d)。本次發布後只整理文件與本機驗收檔，不變更線上程式或 R2 圖資。操作見 [README](../README.md)，測試方法見 [實驗紀錄](EXPERIMENTS.md)，地景規劃見 [計畫](PLAN-landscapes.md)。以下舊日期段落為歷史紀錄。

- **正式發布**　[Cloudflare 主站](https://somewhere.itsmigu.com/) 已切換 100% 流量至 `ede1e1d2-ce2e-445c-8a7c-e830a3af4c9a`。首頁與九個更新檔均已回讀，符合本機建置。[Pages 工作流程](https://github.com/ianlkl11234s/taiwan-diorama/actions/runs/49469657024) 成功，備援站模型頁也符合建置。前版為 `db42e42`，Cloudflare 版本 `ce85dae4-37be-42ea-87fe-bfdb0e761400`。
- **畫面決策**　保留微縮模型的整體感。生成採固定展間、分層預覽與淡入，優先保留完整模型品質。池岸、林冠、感潮水色與衛星雲影屬視覺示意。分享保存構圖與主要設定，收藏只存本機。
- **本機**　建置與 16 處圖磚、16 處 Chrome 模型巡檢通過。離島四處缺樹冠，南竿和綠島僅有較粗高程。首次入夜曾出現 275 ms 幀間隔，未證實排除。
- **正式站 Chrome**　1.6 km 方形各一次，三處均依序出現預覽與模型。安南圓形分享重開後，相機、光影與展示設定比對一致。

| 樣區 | 地形預覽 | 3D 就緒 | 圖層檢查 |
|---|---:|---:|---|
| 臺北信義 | 4.07 秒 | 6.24 秒 | 3,192 棟建築 |
| 臺南安南 | 3.00 秒 | 5.85 秒 | 魚塭 290 面，另有示意鄰池 140 面 |
| 臺東池上 | 3.23 秒 | 3.77 秒 | 田區 297 筆，水路 57 段 |

就緒時間不含所有後載圖層。低階實機與正式站多人容量未驗證。下次優先重測安南冷啟動首次入夜，再評估圖磚下載延遲。碼頭輪廓、雷達降雨及逐棟碰撞仍待補足。

本機驗收檔集中於 `work/releases/2026-12-15-d6cee31/`，詳見該目錄的 `README.md`。此目錄由 Git 忽略，不在部署包中。正式版驗收使用的 4416 預覽站已關閉。

## 歷史紀錄｜微縮山景圖標與城市效能（2026-12-14）

本輪最後發布的程式版本為 [eda104e](https://github.com/ianlkl11234s/taiwan-diorama/commit/eda104e)，Cloudflare 版本 `88a312b8-c67c-475f-aacc-fa43e48aec35`，[GitHub Pages 部署成功](https://github.com/ianlkl11234s/taiwan-diorama/actions/runs/49237490599)。兩站的首頁、選點頁、模型頁及兩個圖標檔都已回讀，與本機建置逐檔一致。

| 提交 | 範圍 |
|---|---|
| `20d8bfc` | `web/geometry.js`、`web/main.js` 的城市渲染優化 |
| `ed3fd39` | `docs/PERF.md`、`docs/HANDOFF.md` 的效能測試與發布紀錄 |
| `eda104e` | `public/somewhere.svg`、64 × 64 PNG 相容版，以及三個 HTML 入口的圖標連結。定案為山峰與模型底座 |

**下輪建議先量跨年近景。** 參閱 [下一輪效能實驗](PERF.md#next-render-tests)。收尾時工作區另有未提交的步道功能與資料，包含共用的 `web/main.js` 和 `web/viewer.html`。先查 `git status -sb` 和 `git log -5 --oneline`。若需重現本輪對照，從 `eda104e` 獨立建置，避免步道留白改變樹木數量。

## 前次發布｜城市渲染效能（2026-12-14）

[正式站](https://somewhere.itsmigu.com/web/) 的效能更新來自 [20d8bfc](https://github.com/ianlkl11234s/taiwan-diorama/commit/20d8bfc)，當次 Cloudflare 版本為 `8360c292-7de8-4d43-9ddb-556359c45779`。發布前版本為 `2b65226a-cd45-43d9-a4c8-89b8bfff7c35`。這次只更新靜態網站，未改 R2，未包含另行開發的步道功能。

- `web/geometry.js` 僅保留建築與立面的有效陣列。`web/main.js` 延後建立未用樹冠、精簡地面投影緩衝，調整地形與建築著色、深度解析和靜止更新。
- [效能紀錄與回歸驗收](PERF.md) 包含 Mac M3 實測、分區實驗及限制。一般近景固定工作量約省 5–9%，跨年近景約慢 3%。仍須追蹤跨年 CPU、整機 GPU 及長時間觀看幀距。
- 正式站回讀兩份 HTML、viewer、main、geometry、moments、crowd-lab 共七個檔案，均與驗收建置相同。實機 Chrome 已驗證 13,052 棵彩色樹幹、切回白模與跨年動畫，跨年為 65,000 人、4% 暖光、337 輛車，煙火開啟。

## 已完成任務原文與量測方法（發布前基準）

以下保留原始測試條件，版本與部署資訊以本頁上方為準。

### 從哪裡接手

- Repo 為 `GIS/taiwan-diorama`。交接時 `main` 與 `origin/main` 都在 [049735b](https://github.com/ianlkl11234s/taiwan-diorama/commit/049735b0537283a130b2b94e8952edd57d622232)，已含城市時刻、跨年人海、煙火、樓面反光與殘煙。Cloudflare 版本 `2b65226a-cd45-43d9-a4c8-89b8bfff7c35`，[Pages 已成功](https://github.com/ianlkl11234s/taiwan-diorama/actions/runs/49221570118)。後文的「本機候選」與未追蹤檔案描述均為發布前紀錄。
- 先跑 `git status --short --branch`、`git log -1 --oneline`。保留其他人的變更。若 HEAD 已前進，以實際修改前版本建立對照並記下 SHA。以下在 repo 根目錄執行，兩份建置不要互相覆蓋。

```sh
BASE=$(mktemp -d /private/tmp/diorama-base.XXXXXX)
echo "$BASE"
npm run build -- --outDir "$BASE"
npm run dev
```

另開終端時請沿用上一步印出的實際目錄。開發站使用 Vite 輸出的網址。先測一般模型，再測城市時刻。

| 測試對象 | 本機路徑 | 要分辨的成本 |
|---|---|---|
| 象山・信義白模 | `/web/viewer.html?pack=xiangshan-xinyi&style=white` | 一般樹冠遠近切換、地形、陰影 |
| 同一包彩色微縮城市 | `/web/viewer.html?pack=xiangshan-xinyi&style=city&time=0.98` | 彩色樹叢、窗燈、立面與後製 |
| 淡水河口 | `/web/viewer.html?pack=tamsui-estuary&style=city` | 確認跨地區有效，避免只對 101 調參 |
| [101 跨年](https://somewhere.itsmigu.com/web/viewer?scene=nye&crowd=1) | `/web/viewer.html?scene=nye&crowd=1` | 移動時全景重繪、靜止時底圖重用、煙火與人車 |
| [地圖選點](https://somewhere.itsmigu.com/web/) | `/web/` → 台北 101 → 2 km → 生成模型 | 動態生成、第一幀與記憶體，分開記下載與繪圖 |

### 第一個實驗最值得做什麼

1. **先拆成本。** 固定鏡位與解析度，分別測原版、暫時隱藏樹幹、所有樹、一般建築、信義立面、地形，以及保留網格但換簡單材質。一次只改一項，暖機後再量，完成即還原。先在一般模型做，跨年場景切換後須讓快取失效。區分陰影重建和單純相機移動。[舊 P0 實驗](PERF.md) 當時最貴的是地形，後來已改過，數字不宜直接沿用。
2. **若樹木占比高，先試分區與遠景樹幹。** `web/geometry.js` 的 `treeMesh()` 已有 instancing 和近／遠 LOD，但 `web/main.js` 的 `setStyle()` 在 `city` 會隱藏 `treeInst`、另建 `groveMesh()`。跨年預設也是 `city`。用 `__diorama._dbg().model.traverse(...)` 找 `grove-trunks` 和 `grove-crown-0/1/2`，只切 `treeInst.visible` 量不到跨年樹叢。先試按空間分批、離屏整批剔除，再試依投影大小簡化遠處樹幹。保留原樹序、色差、高度與近景輪廓，加入切換緩衝以免閃跳。同步量新增 draw calls 和 CPU，別只追求少畫三角形。
3. **若建築占比高，先分清頂點與像素成本。** `web/geometry.js` 的 `buildingGeometry()` 已把建築合成一份索引網格。先比較整批與分區剔除，避免逐棟建立 Mesh。若材質較貴，改測 `web/main.js` 的 `buildingMaterial()` 遠景窗格、立面細節與 `detailLayers`。留意 `aBid/aH/aBase/aColor`、`userData.tops`、地標、點選與樓高著色。`web/spark-light.js`、`web/exporter.js` 仍需完整建築幾何。鏡頭外物體可能投影到畫面內，別用主相機可見性直接刪除投影物。
4. **若主要是填色或後製，照證據轉向。** 看 `web/main.js` 的 `frame()`、`renderMain()`、`ensurePostTargets()` 與 `web/crowd-cache.js`。已有靜態底圖、深度、柔光重用及動態 DPR。固定鏡位快取命中時通常不重畫建築與樹，別把常駐成本全算到幾何。過去強制每次拖曳都降 DPR、把人車延後合成均未穩定變快。不要靠降低解析度、FPS、人口或關閉暖光取得表面改善。

**本次盤點**：用原始 `trees.f32` 與現有 Three.js 幾何計數，象山信義 13,052 棵，彩色樹冠 297,272 個三角形、樹幹 313,248 個，合計 610,520 個。一般主題近／遠樹冠為 1,044,160／261,040 個。這是整批幾何量，未計視野剔除、遮擋與額外渲染遍數，不能直接推算幀耗時。

### 如何量與交付

- 一般模型載入後，在主控台執行 `JSON.parse(await __diorama.perf({orbitMs:10000,sliderMs:4000,dpr:2}))`。這會改鏡位及時間，畫面對照另開乾淨頁面。工具的 `gpu_ms_per_frame` 包含 CPU 提交和讀回等待。檢查 `renderer.info` 時應以一次完整畫面為單位累計各 pass，勿只讀最後一張全螢幕矩形。
- Mac 用有視窗 Chrome，確認 ANGLE Metal，固定 1100 × 760、DPR 2、同一資料包與相機軌跡。改完跑 `npm run build`，以修改前建置與 `dist` 依原、新、新、原交錯測。兩版分別量 90° 旋轉、往返縮放、固定觀看、暫停、至少一次五分鐘常駐。記錄實際 DPR、FPS、P95 幀距、每幀耗時、draw calls、三角形、CPU、整機 GPU、JS heap、首幀及快取重建。若幀率封頂，優先看相同畫面成本。量測有波動就列出範圍。
- 跨年已有 `python3 scripts/experiments/bench-crowd-mac.py dist /private/tmp/city-new --gpu`，把 `dist` 換成基準目錄並使用不同輸出路徑即可測舊版。省略 `--gpu` 預設五分鐘。腳本會關煙火且略過外部圖磚，另做煙火開啟的完整 30 秒循環及真實選點生成。參考 [Mac 測試紀錄](crowd-research.md)。
- 歷史參照：M3 跨年旋轉 59.01 FPS、縮放 60.10 FPS，固定觀看刻意限制在約 15 FPS。正式站單次 101 周邊 2 km 生成 5,885 棟、4.82 秒，跨年就緒 6.41 秒。內附象山包為 2.4 km，兩者不可直接比較。舊截圖在 `~/Desktop/Pulse圖片/2026-12-14_城市時刻正式站驗收/`。
- **驗收**：同鏡位比較白模、彩色、夜景、街角、全景及跨年。往返跨越分區邊界，檢查樹木突然消失、立面閃爍、陰影斷裂、塔樓與煙火受光。確認一般模型靜止不重繪、跨年仍有 65,000 人、4% 暖光、人車與五幕煙火，切換主題、玻璃、景深、地圖選點及匯出正常。若改了共用幾何，驗證 GLB／STL 完整度。
- **交付**：保留有實測收益且畫質可接受的改法，撤掉自己無效的試驗。將前後數據、失敗方案與限制寫回 `docs/PERF.md`，同鏡位截圖與原始測量存到桌面當日的 Pulse圖片 資料夾。向使用者說明 CPU 與 GPU 是否各自改善、還有哪些未驗證項目。

## 前次交接｜16 個主題與象山站修正

本次發布範圍包含主題色票、獨立景深、霧玻璃箱預設與象山站地下輪廓修正。操作入口見 [README](../README.md)，驗證條件見 [實驗紀錄第十二節](EXPERIMENTS.md)。資料修正在瀏覽器套用，未重建 R2。正式版辨識方式為三個分類共 16 張色票，內附象山包載入後為 4,808 筆建物。實際發布結果以 Cloudflare 版本與 GitHub Pages 執行紀錄為準。

## 前次發版｜b033cce 無框焦段

`b033cce`（`feat(viewer): 焦段控制獨立於攝影棚並保留無框鏡頭設定`）已推送至 GitHub `main`，並部署至正式站：Cloudflare 版本 `45d6111b-98f3-4dca-8c3a-daf1402d8440`、[正式站](https://somewhere.itsmigu.com/) 與 GitHub Pages workflow `49131008606` 均已成功。未更新 R2。

- 正式站實測：以台北 101 周邊、2 km 產生 5,886 筆建物；12 個風格按鈕正常，信義近景選項隱藏無誤。已驗證白卡紙藝與無框鏡頭。2400 × 1740 PNG 下載驗證屬前版 c741b9f。遠端 `index.html`、`viewer.html` 及兩個 JS bundle 與本次 build 逐檔比對一致。
- 焦段現在不再依賴攝影棚：無框狀態即可使用 35／50／85 mm；50 mm 對應垂直 FOV `26.99°`，直接開啟 `viewer.html?pack=xiangshan-xinyi&style=card&lens=50&glass=0` 亦已驗證。切換木框後再關閉仍會保留焦段。
- P8 地標零件見 `web/landmark-parts.js` 與 `web/landmarks-geo.js`，程序建模屬外觀近似；P9 木框與底座見 `web/studio.js`，燈光、焦段、狀態及輸出在 `web/main.js`。P2 台北 I3S 仍只在本機比較頁，P5 全國三維服務尚未接入；基準資料仍含 GBA，商業限制未解除。
- 效能抽測、方法與未涵蓋範圍見 [實驗紀錄第十一節](EXPERIMENTS.md#十一正式發版無框焦段與效能抽測2026-12-14)。本機海報在 `renders/preview/p89/`，不隨 Git 提交。

## 前輪交接｜P8、P9 本機收尾

P8、P9 於 4f85deb 合回 main，原始試作基準為 `dc0dfbe`。可用 `npm run dev` 開 [白卡紙藝攝影棚](http://localhost:4385/web/viewer.html?pack=xiangshan-xinyi&style=card&time=0.34&glass=0&studio=oak) 比對；當時有 12 種風格，攝影棚可獨立開關。

## 前輪交接｜台北 101 建築素模

**已按站主要求暫停。** 彩色小店和機車讓畫面偏向可愛玩具，站主更喜歡建築事務所的素模。保留彩色試驗供對照，下一次若續作，先看白模的量體、陰影、材質與比例。這一輪只存本機，沒有 push、部署或更動 R2。下方第十一至十七輪是先前的發布紀錄。

1. 用 `npm run dev` 啟動，先開 [信義街屋白模](http://localhost:4385/web/viewer.html?pack=xiangshan-xinyi&style=white&view=block&time=0.35&glass=0)，切「屋頂」「騎樓」「台北 101」看不同尺度。用 [同視角彩色版](http://localhost:4385/web/viewer.html?pack=xiangshan-xinyi&style=city&view=block&time=0.35&glass=0) 比較。
2. 當時共 10 套風格。新增的「白卡紙藝」與原本的「紙質透光」各自獨立。這次選定的素模是「純白建築」搭配「原色」。新街區零件只在含台北 101 地標的場景試作，近景按鈕依可用位置顯示。
3. `web/main.js` 管理視角、光照與風格切換，`web/xinyi.js` 負責選點和分距離顯示，`web/parts.js` 與 `web/stores.js` 產生幾何。Blender 小吃店與機車的重建方式見 [README](../README.md#台北-101-微縮街景試作)。
4. 附加細節為示意，只用於互動畫面及 PNG 海報。整城 GLB、STL 未納入這批附加零件，未做列印驗收。Chrome 實測、限制與本機截圖目錄見 [實驗紀錄第四節](EXPERIMENTS.md#xinyi-1213)。

## 東西在哪

| 項目 | 位置 |
|---|---|
| 專案（本 repo） | `GIS/taiwan-diorama`（正式名稱：**某處 · SOMEWHERE**），公開 repo https://github.com/ianlkl11234s/taiwan-diorama（main，MIT） |
| 正式站（Cloudflare） | **https://somewhere.itsmigu.com/**（`wrangler.jsonc`＋`_headers`，Worker `somewhere-itsmigu-com` 純靜態資產，Custom Domain ＋ HTTPS 自動維護） |
| 備用站（GitHub Pages） | https://ianlkl11234s.github.io/taiwan-diorama/ （`push main` 由 `.github/workflows/pages.yml` 自動建置部署） |
| 網頁原始碼 | `web/`（`index.html`/`app.js` 選點頁、`viewer.html`/`main.js` 模型引擎、`styles.js`、`weather.js`、`landmarks-geo.js`、`rail.js`、`traffic.js`、`exporter.js`、`gen/` Worker 建包）；`npm run dev`／`npm run build` |
| 建包規則（Python 與瀏覽器共用） | `web/build-rules.json`、`web/landmarks.json`、`web/data-sources.json` |
| 預烤資料（線上 R2） | `https://data.itsmigu.com/diorama/`：v1＝`buildings_z14`、`osm_z14`、`canopy_z14`.pmtiles＋`placenames.json`；v2＝`buildings_z14`（臺中官方）＋`poi_z14`（4.66 MB）＋`rail_z14`（0.21 MB）；**v4＝`buildings_z14.pmtiles`（125.8 MB，全臺＋澎湖／金門／馬祖／小琉球／綠島／蘭嶼）** |
| 已上傳、網站尚未切換的建物圖磚 | `v7/buildings_z14.pmtiles`（123.0 MB，2026-12-24 上傳，公開網址整檔 sha256 相符）。`web/data-sources.json` 已指向 v7，隨下次上線生效；結果與抽查見 [PLAN-coverage.md](PLAN-coverage.md) |
| 預烤資料（本機成品） | `work/p1/out/`（v1）、`work/p1/out_v2/`（v2）、`work/p1/out_v3/`（v3 88.7 MB）、`work/p1/out_v4/`（v4 125.8 MB），gitignored |
| 預烤與實驗／驗收腳本 | 預烤管線：`scripts/p1/`（`run.py`、`fetch_addresses.py`、`build_buildings_v3.py`、`build_buildings_v4.py`、`patch_v4_islands.py`、`build_quality_map.py`、`build_poi.py`、`build_rail.py`）；實驗先導：`scripts/experiments/exp_addr_enrich.py`；GPU 自動驗收：`scripts/verify/` |
| 上傳 R2 | 站主本機上傳工具 `pulse-secret-run diorama-put`（預設 dry-run；支援 `--version vN`；同名不覆寫，傳完公開網址逐檔核對 SHA-256）。**寫 R2 前要站主同意** |
| 臺中官方建物原檔 | `GIS/taipei-gis-analytics/data/raw/base_map/taichung_buildings_114/`（含 SOURCE.md，gitignored）；處理檔 `work/p1/official/tc114.gpkg`（326 MB） |
| 原始資料（Python 建包用） | DEM、GBA 建物、OSM、樹冠在 `GIS/` 其他 repo，路徑見 `README.md`（可用 `DIORAMA_GIS_ROOT` 指定） |
| 建物資料研究筆記 | analytics 分支 `docs/official-buildings-diorama`（worktree `taipei-gis-analytics/.worktrees/docs-official-buildings/`）：`docs/topic-research/official_buildings_for_diorama.md`、`open_buildings_sources_for_diorama.md`，已 push（未開 PR） |
| 預覽與驗收截圖 | repo 內 `renders/preview/`（歷史基準圖）；各輪最新對照截圖存於本機桌面的歸檔資料夾（不進公開 repo） |

## 先前發布紀錄（第十一至十七輪）

- **第十一～十七輪升級已全數完成、部署至正式站 https://somewhere.itsmigu.com/ 並同步 GitHub `main`**（R2 `v4/buildings_z14.pmtiles`、`v2/poi_z14.pmtiles`、`v2/rail_z14.pmtiles` 皆已上傳並通過公開網址 SHA-256 核對）：
  - **品牌定名與現代無襯線介面（第十七輪）**：正式定名 **「某處 · SOMEWHERE」**（`somewhere.itsmigu.com`）；全站改為俐落無襯線字體（`PingFang TC / SF Pro Display / Noto Sans TC`），面板霧面實底拉高至 `0.94`／`0.88` 徹底防止底圖透字重疊；選點頁與模型檢視頁同步實裝 **三段式收合側欄（`收｜簡｜全`，版本 D 定案）**。
  - **8 套並列風格與真實建築細節**：純白建築、紙質透光、夕陽暖光、翡翠切塊、日落壓克力、霧玻璃箱、樹脂沙層、**煙雨微境**（4×2 對稱排列；預設垂直 `1.0×`，全風格統一連續時間、玻璃、浮動、慢轉與四段天氣）；建築外牆依高度分級＋ ≥ 24 m 屋突機房與水塔＋深淺岸線水體＋零色差 Linear HDR 移軸景深。
  - **模組化臺灣地標／橋梁庫（14 建築＋5 橋梁）**：`web/landmarks-geo.js`＋`web/landmarks.json`＋「地標色」開關＋平地超高樓自動誇張上限＋全站 OSM `building:part`。
  - **真實夜景與光學 Bloom**：商辦連片燈帶＋住宅暖窗＋一樓騎樓暖光＋針點路燈（`lighten` 最大值混合不過曝）＋塔冠與紅拱橋投光＋水面有機金色倒影＋四分之一解析度 HalfFloat 光學 Bloom（精準單次 ACES＋Linear→sRGB，景深開關零色差）。
  - **互動天氣系統（晴朗／多雲／細雨／驟雨）**：`web/weather.js` 14 組三層 3D 立體雕塑積雲（196 實例單 draw call、即時太陽法線打光與雲底城市暖光）、3,600 道抗鋸齒極細漸變雨絲、850 組地形高程微濺水花、10 道斜向雨霧薄紗、濕潤路面／屋頂有機積水反光、三層隨機極細 3–7 m 水面漣漪。
  - **5 種表現法與迷你台灣 POI**：原色、單色、「我家」點選／座標紅塊同步擴散波紋（含地面動態波前環）、迷你台灣 9 大類 POI 分色與細針＋游標懸停提示（已上傳 R2 `v2/poi_z14.pmtiles`）、高度天際線（4 色帶＋樓高篩選）。
  - **多形狀裁切與貝茲曲線編輯器**：`web/shape-utils.js`＋`web/app.js` 支援方形／圓形／多邊形／**貝茲曲線**（鋼筆點拖拉把手、手繪圈畫轉可調節點、6 點圓起手、拖移節點與切線把手、de Casteljau 邊緣加點、雙擊切平滑／尖角、Alt 拆把手、右鍵／Delete 刪點）＋經緯度定位＋4 種底圖切換。
  - **軌道光帶、車流光軌與一鍵匯出**：全臺 38 條真實軌道光帶（已上傳 R2 `v2/rail_z14.pmtiles`、`web/rail.js`）、GPU 雙向車流光軌（`web/traffic.js`）、三列卡片式清晰匯出面板（2400×1740 展覽海報 PNG／150 mm 水密 3D 列印 STL／GLB，`web/exporter.js`）。
  - **建物 v4（全臺本島＋澎湖／金門／馬祖／小琉球／綠島／蘭嶼，已上傳 R2 `v4/buildings_z14.pmtiles` 125.8 MB）**：臺中 114 官方 100% 保留＋臺北建照校準 6,698 棟＋15 縣市門牌樓層校準 95,392 棟（MAE 17.0→7.7 m）＋Voronoi 切分 50,790 塊 GBA 糊塊為 434,001 棟＋五大離島疊合 Overture 2026-11 真實輪廓與門牌補棟（**馬祖 963 棟、金門 25,756 棟、澎湖 34,389 棟、小琉球 3,642 棟、綠島 987 棟、蘭嶼 1,438 棟**）。
  - **全臺建物精細度分布圖與即時徽章**：`scripts/p1/build_quality_map.py` → `web/building-quality.json`（37.4 KB，1,477 個 z13 格涵蓋本島與所有主要離島含馬祖），選點頁即時顯示建物完整度與來源，右上角一鍵開關全臺熱圖與 6 處推薦點（含澎湖馬公、馬祖南竿）。
- 整站仍為非商業使用：臺中以外的建物高度回填與部分補底仍含 GlobalBuildingAtlas（CC BY-NC 4.0）。

## 待站主決定（2026-12-12 已問、未回）

1. 中區老街屋放大 3 倍後像細長的塔：先維持（推薦）／臺中降垂直誇大／限制高寬比。
2. 一座廟對到多棟官方建物（177 座）：照現在（推薦）／OSM 廟不被官方取代。
3. 臺中以外改用 Overture（OSM＋中山大學 Shi 團隊 AI 建物）要不要用 Shi 的 AI 建物：用（推薦，留來源欄）／只用 OSM。
4. 要不要另開「規則推估高度」實驗（用臺中官方樓層訓練、驗證）：要（推薦）——不做就一直不能商用。
5. 改 Overture 後南部建物變稀（屏東總面積 −38%）：接受並用航照抽查（推薦）／保留 GBA。
6. 上線：網域（建議 `diorama.itsmigu.com`）、託管（建議 Cloudflare Pages）、P4 部署同意。
7. analytics 研究筆記分支要不要開 PR 合進 master（已 push）。

## 待辦

- [ ] Edge、Safari.app 手動檢查（清單在 `docs/P3-PROGRESS.md`）。
- [ ] 地名缺「玉山」、頭城「大溪」（內政部地名沒有）→ 從 OSM 補，產生 `placenames.json` 新版上 R2 v2（需同意）。
- [ ] 依上面 3–5 題的答案：建物 v3（Overture＋臺中官方＋推估高度），授權改 ODbL 並更新署名頁；之後才能談商用。
- [ ] 臺中港區幾塊被拿掉的 GBA 大斜塊沒有官方建物對應（可能是料場），有航照時確認。
- [ ] 離島樹冠（Meta × WRI 目前僅覆蓋本島）與雲林縣門牌（下載站有反爬蟲驗證先略過）尚未涵蓋；馬祖與小琉球地形仍依賴 GEBCO（無 20 m DTM）。
- [ ] 本機空間（磁碟很緊）：`work/p3/pw-browsers/`（約 640 MB，自動測三瀏覽器用）、scratchpad 樣本、垃圾桶約 700 MB，不需要時清掉；`work/p1/official/`、analytics 的臺中原檔重建 v2 時要用。

## 慣例

- 只支援桌機；UI 為霧面實底直角玻璃片（圓角 2px、無襯線字體、雙頁統一三段 `收｜簡｜全` 收合）。
- 長工作要可中斷續跑（`.done` 標記＋原子改名）。
- push 前掃描本機絕對路徑、公司名、祕密字樣（掃描指令記在站主的私人記憶，不放公開 repo）。
- push、寫 R2、正式部署都要站主同意。
