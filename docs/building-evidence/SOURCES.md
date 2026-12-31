# 來源實測與使用界線

Cloud 2026-12-31。可重跑 `python scripts/building-evidence/run.py --research --all`。原始端點、HTTP、MIME、位元組和 curl 返回碼見 [research.json](research.json)，快取版本和 SHA-256 見 [tiles.json](tiles.json)。HTTP 200 只代表該回應可讀。未確認自動化、建模或發布權的用途一律 HOLD。未下載 Google 地圖、街景或任何新航照，沒有付費或繞過限制。以下的「既有」指使用本專案已備妥的資料，未重新從該提供者抓取原檔。

## 逐項判定

|資料與日期|範圍與尺度|本次 Cloud、取得與自動化|可做的事與限制|
|---|---|---|---|
|國土測繪中心 PHOTO2|臺灣正射拼接，逐景拍攝日期、原生地面解析度與缺帶未知。JPEG、GoogleMapsCompatible，z19 在北緯 24° 約 0.27 m/顯示像素|無 key 讀 [WMTS 目錄](https://wmts.nlsc.gov.tw/wmts/1.0.0/WMTSCapabilities.xml) 200。未抓圖。目錄不保證每區均有最高層|[供應表](https://www.nlsc.gov.tw/cp.aspx?n=1549) 將網路服務列非加值。批抓、量測轉製模型與散布 HOLD，需另核對圖資加值授權及署名|
|中央開放資料目錄|依資料集，未假定同版或全島齊備|data.gov.tw v2 API 無 key，4 份 JSON 皆 success、license 1。可做低頻程式查詢。四個 resourceDownloadUrl 實測 HEAD 均 403，含重試，未取得新原件|僅授權標示的下載檔適用 [政府資料開放授權條款第 1 版](https://data.gov.tw/license)，可改作與公開，註明機關、資料名、條款、版本與修改。不延伸至其他外連服務|
|全國三維建物|全國建物白模與部分細緻模型。個別測製年、LOD、精度未由節點驗證|[平台說明](https://www.nlsc.gov.tw/cp.aspx?n=16733) 200，無 key。I3S、3D Tiles 只核服務說明。樣本申請涉及身分認證|非加值網路服務。自動取模、快取、轉換和發布 HOLD。另見 [電子檔授權](https://www.nlsc.gov.tw/cp.aspx?n=1548)|
|臺北市都發局 Build_114MP|臺北市 114 年 LOD1。4326，正高 EGM96 5773 公尺，實際精度未知|無 key 讀 [SceneServer layer 0](https://www.historygis.udd.gov.taipei/arcgis/rest/services/Hosted/LOD1_2025/SceneServer/layers/0?f=pjson) 200，未抓節點|既有 docs/EXPERIMENTS.md 有介接說明。免費介接的離線衍生權未確認，批次、改作與發布 HOLD|
|Overture Buildings 2026-11-18|臺灣含離島的向量面與部分高度屬性。沒有固定公尺解析度，缺測隨上游而異|無 key 的公開 S3 release listing 在本機 curl 56，非「無資料」。可在允許環境按 release 與 bbox 自動讀 GeoParquet。實際讀 v7 的 ov_*|沿用 README 所列 © OpenStreetMap contributors、Shi et al. 2023、Overture Maps。ODbL 與 CC BY 4.0 依上游標記分別處理。新 release 先查 [attribution](https://docs.overturemaps.org/attribution/)|
|OpenStreetMap|道路、地類、POI、面與部分樓層。專案台灣 PBF 日期 2026-06-22，各物件時間不一|[copyright](https://www.openstreetmap.org/copyright) 200，無 key。使用既有 OSM v1、poi v2、v7。更新用合法區域 extract，禁用一般底圖端點做批次|可衍生、公開。© OpenStreetMap contributors，ODbL 1.0。公開使用衍生資料庫要履行相同方式分享與提供資料庫或變更途徑，Produced Work 要署名及授權連結|
|DSM 與 DTM|[內政部 35430](https://data.gov.tw/dataset/35430) 20 m 地形，目錄涵蓋至 2021-12-31，2025-12-06 更新。專案標 2024，兩者未證明等同。臺北 DSM 年份、完整度、GSD 未驗|DTM 目錄 200，原檔 HEAD 403。實用專案高程服務，無 key，按需快取。[都發局入口](https://udd.gov.taipei/primary-services/urban-measurement) 200，未取得可自動取用的 DSM|DTM 開放檔可改作並署名內政部。DSM 的申請、費用、離線衍生與發布 HOLD。不同垂直基準或時間不能相減。無新 DSM 樓高|
|Mapillary|群眾逐張街景，臺灣路段、日、解析度視序列，未驗本框|開發文件 curl 56。Graph API 需 token，沒有驗證 token、速率及現行授權|影像和偵測成果須分查。自動化、量測、衍生模型、署名條件與發布 HOLD|
|Sentinel-2 L2A|全臺可能有多時相覆蓋，10 m 可見光與近紅外、20/60 m 其他波段。未抓到本輪 scene 日期|Copernicus OData curl 56，目錄通常免 key，下載依服務須 OAuth。另用 [Earth Search](https://earth-search.aws.element84.com/v1/search) 查竹科 2026-01 至 12 月前五筆，HEAD 以外的 GET 403，重試相同|Copernicus 開放影像可程式取用、改作、發布，依產品標示 Contains modified Copernicus Sentinel data (年份)。本次新影像 HOLD，尺度不足以分戶|
|ESA WorldCover v200|2021 全球 10 m，專案重投影至約 23 m，局部取樣約 20 m。未涵蓋值記未知|無 key，實讀 repo data/worldcover.pmtiles，15 框皆有值。可重複運算|© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium。[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)，本次比對降採樣分類。參與生成，不能當獨立真值|
|[臺中 158889](https://data.gov.tw/dataset/158889)|全市 114 年版，2025 全年，2026-12-26 更新目錄，1/1000 向量|無 key，200，外鏈 403。讀專案 v7 tc114、tc114_est，沒有新下載原圖。樓層換算高度不是實測|臺中市政府，政府資料開放授權條款第 1 版。tc114.json 復原 v7 內環，座標改局部公尺，不散布原始圖檔|
|[臺北門牌 155472](https://data.gov.tw/dataset/155472)、[建照 151936](https://data.gov.tw/dataset/151936)|臺北市點位 2026-12-02、建照套繪 TWD97 目錄更新 2026-10-05，個案時點、精度未知。專案既有門牌涵蓋 15 縣市|無 key，兩項皆 200，外鏈 403。實讀 v7 的門牌分棟與建照結果|臺北市政府，政府資料開放授權條款第 1 版。可自動處理開放檔，標示來源，避免發布逐戶資料、門牌最大樓層和基地高度混用|
|Esri World Imagery|臺灣局部航照衛星拼接，時相、來源與解析度需逐點查|MapServer metadata 200，無 key。未抓圖|不是衍生授權證據。自動取像、轉製、署名與發布 HOLD|
|KartaView|群眾街景，台灣實際道路、日期、解析度未知|首頁 curl 56，API key 及服務條件未證|自動取像、轉製、署名與發布 HOLD|
|校園既有樓層紀錄|以棟為單位，日期依各 facts。157 筆具來源欄位的既有樓數|成大原 PDF 此次 curl 56。無新檔。僅用 repo 內已整理的結構化紀錄核對，無需 key|不宣稱全部是官方測量。原表、圖片與再散布 HOLD。保留原出處，個案不外推|
|GlobalBuildingAtlas|TUM Zhu et al. 2025，既有高度補值，台灣逐棟可用性不一，原始精度未重驗|已封裝於 v7，按原圖磚程式讀取，無 key|[CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/)。非商業、署名、標示修改。混合圖磚、候選與驗收圖整體延續非商業限制|

## 交付界線

程式授權依 repo 的 MIT。地理資料和模型另依 [README](../../README.md) 與 [data/SOURCE.md](../../data/SOURCE.md)。進 Git 的是方法、統計、少量查核索引和政府開放輪廓的局部差異。完整候選、含現有手工成果的畫面和快取只在工作區。公開應用前須再查所有混合圖層和原有手工判讀成果的權利，勿以本次測試代替授權。

若取得可用航照，保存圖層、拍攝日、地面解析度、座標系、授權版本與署名。至少以兩個不共線方向的路口或固定控制點核對偏移，分別記屋緣與牆腳。街景留意透視、入口層與斜坡。只有同時對到建物 ID、位置和年代才能提出有證據的校正。資料不足保留 HOLD。
