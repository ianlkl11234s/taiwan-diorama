# 資料來源（diorama／象山・信義）

產生日期：2026-12-11（`scripts/01_build_pack.py`，參數見 `recipe.json`）。原始大檔都留在上游 repo，這裡只放衍生的資料包（約 830 KB）。

| 資料 | 來源 | 授權 | 口徑 |
|---|---|---|---|
| 高程 | 內政部 20 m 數值地形模型（DTM）2024，`taipei-gis-analytics/data/raw/base_map/dtm_20m/不分幅_台灣20MDEM(2024).tif` | 政府資料開放授權條款第 1 版 | TWD97 TM2 → 局部 TM（中心原點），cubic 重採樣 20 m，外圈多留 3 格給上採樣。框內 1.6–184.8 m；nodata 0 格 |
| 建物 | GlobalBuildingAtlas（TUM）＋OpenStreetMap，Pulse 的 `public/urban/buildings_value_taiwan.pmtiles`（layer `buildings`，z16） | GBA：CC BY-NC 4.0（**非商用**）；OSM：ODbL | h＝高度（m）。這一塊 5,443 片圖磚切片 → 合併成 4,148 棟（屬性相同者 union＋±0.35 m buffer 閉合細縫），裁到方框內；簡化 0.3 m。本塊 src 多為 osm（4,095 片），GBA（ours2）268 片 |
| 樹 | Meta × WRI Global Canopy Height Map v2（`canopy_height_taiwan_10m.tif`，EPSG:3857、10 m 格＝地面約 9 m） | CC BY 4.0（Tolan et al. 2024） | 樹冠高 ≥ 3 m 的格以 0.7 機率撒一點（格內隨機偏移），第二輪起再排除道路帶（車道半寬＋1 m）1,200 點、鋪面 74 點、城區低矮雜點（非綠地、離建物 20 m 內、樹冠 < 6 m）1,339 點；連同建物內 815 點，剩 13,286 點。樹冠直徑約 8–11 m 為示意 |
| 道路、地面分區、101 裙樓 | OpenStreetMap，`taipei-gis-analytics/data/raw/osm/taiwan-latest.osm.pbf`（檔案日期 2026-06-22；用 ogr2ogr OSM driver 裁出 lines／multipolygons，快取在 `data/cache/`，不進 git） | ODbL，**© OpenStreetMap contributors**（頁面左下已署名） | 道路 2,518 段（footway 1,147、service 518、residential 283、steps 200、path 139、tertiary 66、secondary 64、primary 21、pedestrian 27、unclassified 20、trunk 10、trunk_link 11、其他 12）。寬度：有 `width` 標籤用它（13 段），有 `lanes` 用 lanes×3.3＋2（141 段），其餘依等級預設（見 `ROAD_WIDTHS`）；單行分向的主要道路 ×0.6。第三輪起：主幹道改用**路名覆寫表**（recipe `--road-name-widths`，估計的實際路幅、含人行道，160 段套用；分向道路單側畫一半）；貼車道的人行道（sidewalk／crossing）591 段不畫；本次道路剩 2,009 段。隧道（tunnel／building_passage／culvert）49 段不畫；高架 30 段另做立體（見下一列），其餘短橋 43 段貼地畫。綠地 748 塊（park、garden、grass、pitch…）、鋪面 68 塊（parking、square…） |
| 高架、廟宇（第三輪） | 同上 OSM | ODbL | 高架 30 段（人行空橋 27、信義快速道路 2、匝道 1）做立體橋面，高度＝`height` 標籤，否則 layer × 9 m（車道）／6.5 m（人行），**推估**；廟宇 26 棟（`building=temple` 或 religion＝道教／佛教／民間信仰，與建物重疊 ≥ 50%）。輸出 `features.json` |
| 頂樓水塔、加蓋（第三輪） | **沒有資料來源，是依規則隨機擺放的示意** | — | 水塔 1,403、加蓋 662（固定亂數種子；條件見 notes/DECISIONS.md 第三輪） |
| 水面 | OpenStreetMap 湖泊／池塘（`lakes_ponds_osm.fgb`） | ODbL | 框內 27 塊 ≥ 40 m²，含翠湖（國父紀念館，跨西牆）、永春陂；水位＝邊界最低地面 −0.3 m。`water_river_polygons` 在框內 0 筆 |

## 手動修正

- **台北 101 塔樓／裙樓拆分**：建物圖層把 101 整個基地（塔樓＋購物中心，14,558 m²）當一個 footprint、h=508。第二輪改用 OSM 的 building:part「台北101購物中心」（height=30、building:levels=6）當裙樓，塔樓＝footprint 扣掉裙樓（5,269 m²，h=508）。第一輪的 62 m 方形手動近似只在 OSM 沒有 part 時當退路。

## 畫面上的標示

推估值（主幹道路幅、高架高度、101 竹節比例、車道下切 0.9 m）與示意（水塔、加蓋、樹冠大小）都寫在頁面左下。地形與建物高度為真實資料；垂直誇大預設 1.0×，**地形、建物、樹同倍率**（控制列寫明目前倍率）。地表另加了 ±2 m 以內、只在坡地出現的程序化細節噪聲（平地為 0）。

---

## 全臺線上圖磚資料來源（R2 `data.itsmigu.com/diorama/`，v1–v4）

瀏覽器即時生成模式讀自 `web/data-sources.json` 指定之預烤圖磚：

| 線上檔 | 來源與處理 | 授權 |
|---|---|---|
| `v7/buildings_z14.pmtiles`（123.0 MB，2026-12-24 上傳，取代 v4） | 來源同 v4；另把切在圖磚邊界的建物換回 Overture 原始輪廓、同一棟大樓的門牌併回整棟、建照樓層只套到塔樓（`scripts/p1/podiums.json`）、排除地下設施（`underground.json`） | 同 v4 |
| `v4/buildings_z14.pmtiles`（125.8 MB） | 臺中 114 官方建物圖（100% 保留）＋ Overture Maps `2026-11-18`（含馬祖／金門／澎湖／小琉球／綠島真實輪廓）＋ 臺北市建照套繪圖（`151936`）＋ 15 縣市免費官方門牌坐標（樓層校準、Voronoi 切分 GBA 糊塊、未覆蓋聚落沿路補棟）＋ GlobalBuildingAtlas 高度回填／補底 | 臺中／建照／門牌：政府資料開放授權條款第 1 版；Overture：ODbL／CC BY 4.0；GBA：**CC BY-NC 4.0（非商用）** |
| `v1/osm_z14.pmtiles`（57 MB） | OpenStreetMap 臺灣全境道路、水體、綠地、鋪面、廟宇、`building:part`（含六大離島） | ODbL（© OpenStreetMap contributors） |
| `v1/canopy_z14.pmtiles`（133 MB） | Meta × WRI Global Canopy Height Map v2（10 m 格，目前涵蓋臺灣本島） | CC BY 4.0 |
| [county_streetlights_v1.pmtiles](https://data.itsmigu.com/site/civic_facilities/county_streetlights_v1.pmtiles) | [Mini Taiwan Pulse](https://github.com/ianlkl11234s/mini-taiwan-pulse) 彙整各縣市清冊。信義樣區為臺北市政府工務局公園路燈工程管理處[臺北市路燈位置分布圖](https://data.gov.tw/dataset/128270)。九份樣區為[新北市路燈清冊](https://data.gov.tw/dataset/123962)。同址合併為一處，可能有多盞燈。燈高及 LED 功率僅輔助推估光域，無實測色溫。未收錄處依路網推估，商業建物周邊與步道另以 POI 和 OSM 推估補光。亮度、燈具外形及開關時段皆為示意 | 政府資料開放授權條款第 1 版（路燈清冊）／ODbL（OSM） |
| `v2/poi_z14.pmtiles`（4.66 MB） | 9 大類 POI（校園、醫療、寺廟、交通、公園、商業、超商、公部、警消；整合開放資料與 OSM） | 政府資料開放授權條款第 1 版 ／ ODbL |
| `v2/rail_z14.pmtiles`（0.21 MB） | 全臺 38 條軌道光帶（高鐵、臺鐵、北捷、桃捷、中捷、高捷、淡海／安坑／高雄輕軌等） | ODbL ／ 政府開放資料 |
| `v1/placenames.json`（2.6 MB） | 內政部地名資訊＋OSM 補齊（供搜尋定位） | 政府資料開放授權條款第 1 版 ／ ODbL |

## 城市交通設施

`transit.pmtiles` 由 `scripts/p1/build_transit.py --extract` 使用本機臺灣 OpenStreetMap 快照製作，© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，ODbL。除了軌道、站點和街區設施，本輪加入道路號誌、行人穿越點及鐵路平交道節點。道路走向與可用的車道數、單行方向和層級仍取自既有道路圖磚。標線、路旁設施外型、燈光、車種、速度和停靠時間為視覺推估。

## 地方景觀 P33–P43（2026-12-15 本機）

`data/landscape.pmtiles` 採 z13，隨網站提供。共 47,232 筆來源圖徵（36 類），另有一筆內部海側遮罩。這是製磚前的筆數，跨磚與裁切會改變幾何片段數量。

- [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，ODbL。2026-06-22 臺灣 PBF 的土地利用、自然地貌、作物、設施、海岸線。工業用地名稱以「貨櫃中心／碼頭／場／集散站」結尾時也歸入貨櫃場。分類和物件配置可能與現場不同。
- [農業部農情調查](https://data.gov.tw/dataset/7302)，政府資料開放授權條款第 1 版。114 年快照 44,032 筆，僅取全年且列入程式對照表的作物面積。未命名且缺作物標記的果園以內點對照鄉鎮，限唯一命中、同類至少 15 公頃且占所選作物過半。369 筆有可辨識作物分類，1,112 筆可推估，7 筆標記衝突保留通用外觀。玉井芒果為區域推估。樹形、株距、茶行與設施皆為示意，茶行依地塊中心坡向近似等高線。
- [海保署海灘水質](https://data.gov.tw/dataset/161499)，政府資料開放授權條款第 1 版。透過 [Mini Taiwan Pulse 測站彙整](https://data.itsmigu.com/site/marine/beach_water_quality.geojson) 取 20 處測站位置、名稱及資料中的最後採樣日。另有 OSM 沙灘 336 面、浴場類 4 面。僅兩種面重疊的陸地可放置陽傘與遊客。
- 海側遮罩限本島閉合海岸、浴場範圍與沙灘相交且測站相距不超過 0.002 度。以浴場周圍 0.006 度扣除陸地、沙灘和 0.00009 度緩衝。此版僅福隆符合。新生成模型從已確認海面四方向擴張，遮罩內 0 至 16 公尺相連格點視為 −1.5 公尺淺灘。此為視覺推估，會改變生成模型地形，原始 DEM 不變。1.6 公里福隆樣區修正 886 格，數量記於 `meta.sea.coastline_estimated_cells`。關閉裝飾圖層仍保留地形修正。

重建需 Python 3、Shapely 2、ogr2ogr、tippecanoe，以及同層 taipei-gis-analytics 下的 `data/raw/osm/taiwan-latest.osm.pbf` 與 `data/shared/boundaries/statistics_township_reference.geojson`。在專案根目錄執行 `python3 scripts/p1/build_landscapes.py --fetch --extract`，中間檔位於 `work/landscape/`。年度或筆數變動會停止，應重新核對資料、對照表與介面年份。已有中間檔可略去旗標。以 `pmtiles verify data/landscape.pmtiles` 和 `node scripts/verify/verify_landscapes.mjs` 檢查。

## 衛星地表輔助與比對 P44–P52

- © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium。來源為 [WorldCover v200](https://esa-worldcover.org/en/data-access)，[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。四張原始 10 m 分類影像依眾數重投影為 Web Mercator z12、每磚 384² 個 uint8、北向上、約 23 m。1,333 磚只涵蓋建置腳本列出的範圍。0 表示未知。
- 線上生成只取選區附近的分類圖磚。模型約每 20 m 取樣，中心與 3×3 鄰格至少七格同類才輔助生成。缺值不參與。保留原樓高，僅對面積至少 150 m² 且中心落在自身輪廓的建築檢查歷史水面衝突。工業與光電用地另查穩定樣點中水面是否過半，僅記錄疑點。
- P43 福隆淺灘規則仍保留。另加 147 個海側候選區，以本島海岸附近的沙灘緩衝 0.004 度、港區 0.007 度，扣除陸地和沙地與其 0.00013 度緩衝。新增推估格需與已確認海域相連、在海側、地形高 0 至 24 m、衛星分類穩定為水並避開道路和建物外框。修正沿用 −1.5 m 示意淺灘。河岸只在既有河道旁的裸地加沉積物色調。
- 田區僅由既有田區往外補縫，水面、建成區和林地可限制補縫。衛星切片聯集先與單一 OSM 池塘相交，覆蓋至少一半且達 30 m² 才確認。既有推估鄰池不作設施依據。未納入 MOA 衍生魚塭與其 union，公開使用條件待確認。
- 另用 [Earth Search](https://earth-search.aws.element84.com/v1/) 的 [Sentinel-2 L2A](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/S2L2A.html) 做離線檢查，Contains modified Copernicus Sentinel data (2026)。每次查詢第一頁最多 100 景、全景雲量低於 55%，優先不同日的少雲影像。綠光、近紅外光雙線性重投影，SCL 最近鄰只留 4、5、6 類；NDWI 大於 0 為候選水面。至少兩期同判且勝過反方才納入。含雲、投票相同、無資料均不計。影像與資料日期列於各站 JSON。僅作重疊檢查，無法判定曬池、浮動設施或現況安全。

### 重跑

使用 Python 3、GDAL CLI 和 Python bindings、numpy、pmtiles、Shapely 2、tippecanoe。先完成前節地景資料準備；已備妥的圖磚可略過重建。瀏覽器測試使用 Playwright 和本機 Chrome，預設無視窗。以下用目前的樣區座標與日期範圍。

```sh
python3 scripts/p1/build_worldcover.py --fetch
python3 scripts/p1/build_landscapes.py
node scripts/verify/verify_worldcover.mjs
python3 scripts/verify/verify_sentinel_water.py --end 2026-12-15 --site fulong 121.944556 25.022306 --site anping 120.16342 22.96822
python3 scripts/verify/verify_sentinel_water.py --end 2026-12-15 --site annan 120.12068 23.0231 --dates 5
npm run build
npm run preview -- --host 127.0.0.1 --port 4417
```

在另一終端執行 `node scripts/verify/compare_cover.mjs http://127.0.0.1:4417 baseline`，變更並重建後執行 `COVER_BASELINE=baseline node scripts/verify/compare_cover.mjs http://127.0.0.1:4417 candidate`。只重算現有資料可將 URL 改成 `--score`。可在執行名後列出樣區 id。輸出存於 `work/landscape/satellite/<執行名>/`，包括離線報告與評分 JSON。具備前後資料且有 Sentinel 參考的水面分數若下降，程式會以非零狀態結束。缺少對照檔時只列現有結果。WorldCover 參與生成，其分數不能當獨立驗證。

### P53–P54 池岸與五期水面複查

先有 `s2/annan.json` 再執行下列指令。固定來源清單會核對樣區、中心與日期唯一性。NDWI 使用 B03、B08，另以相同日期的 B03、B11 計算 MNDWI。B11 原為 20 m，雙線性對位至 10 m，解析度無法區分每一道窄池埂。兩項指數均使用大於零的門檻，排除未獲至少兩期且過半支持的格點。資料只在離線驗收讀取。

```sh
python3 scripts/verify/verify_sentinel_water.py --site annan 120.12068 23.0231 --end 2026-12-15 --mndwi --source-metadata work/landscape/satellite/s2/annan.json --output work/landscape/satellite/diagnostic
COVER_BASELINE=checked node scripts/verify/compare_cover.mjs http://127.0.0.1:4417 ponds
```

報告使用 `s2/` 內的 NDWI 做主要回歸檢查，`diagnostic/` 內的 MNDWI 僅供複查，兩者須有相同的影像 ID。每份模型輸出中 `n` 為 WorldCover 參考陣列邊長，1.6 km 樣區為 80。模型含田園的 `mask` 與基礎水體 `base` 均為 160 × 160，北起算。分項計數只代表與指定水體指數的差異。

### P55–P57 沿海低地、聚落與區域色彩

- `scripts/p1/build_landscapes.py` 另讀 `../taipei-gis-analytics/data/intermediate/fishery/aquaculture_water_satellite/aquaculture_water_satellite_pmtiles_input.geojson`。採用 Mini Taiwan Pulse 衛星養殖水體與國土利用 0102 共同支持、排除光電等疑慮的範圍，簡化後外擴 0.0008 度，與本島海岸內縮範圍相交。另將較大的群組向周圍延伸 0.009 度，再扣除海岸外側。兩種輪廓只供判別地景，不代表實際池界或產權。
- 有 WorldCover 且第一種範圍超過選框面積 10% 時，在第二種範圍內將 −3 m 至海面判別門檻的低地抬至門檻上方 0.35 m。避開非池塘的已知水體、濕地、港區和沙灘。這是生成地形的示意修正，會影響模型地表與海面判斷。保留修正前 DEM 供水位估算。範圍超過 10% 可自動啟用田園圖層。
- 自然地景模式在農漁圖層齊全時，僅在 0102 非光電候選區和 WorldCover 水體交集內，按周邊道路與池群主軸配置分池。4 m 格網扣除水路、房屋、既有水面、農地和道路等障礙，留出 4 m 池埂。85 m 中心距內相連至少三口或鄰接既有小池才保留。每次上限 180 面，僅作貼圖，無養殖設備或量測用途。
- 200 m 內只有 4–7 棟鄰居時，弱來源高度須達 45 m、至少四倍鄰棟中位數，且農池占比超過 60% 才標記。保留原值。城市風格依周邊 7 × 7 格分類與鄰池位置調整低樓材質，不代表調查過的屋頂或用途。
- `python3 scripts/p1/build_landscape_tints.py` 讀取 [ESA WorldCover S2 RGBNIR 2021](https://esa-worldcover.org/en/data-access) 的 12 份合成影像縮圖，取 RGB 反射率區域平均，轉換為 0.05 度格網。© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium，[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。網址與授權保存在 `data/landscape-tints.json`。地景面板有可用圖資且選自然地景時，城市風格取中心周圍四格做雙線性內插。依有效覆蓋率、日夜減弱，單色通道乘數限定 0.9–1.1。近海可能混入海色，無法反映即時作物或水質。

### P60 多期水面巡檢

沿用 P54 的 Sentinel-2 L2A 與 WorldCover 參考資料。以下指令補齊四個新增區域。原參考區為安南、布袋、福隆與安平。重建歷史批次時保留各區 JSON 指定的來源清單，重新搜尋可能取得不同日期。前後版須共用同一份參考網格。

```sh
python3 scripts/verify/verify_sentinel_water.py --dates 5 --site tamsui 121.416449 25.16688 --site kaohsiung_harbor 120.285 22.614 --site magong 119.567 23.566 --site qigu 120.099 23.117
node scripts/verify/verify_cover_gaps.mjs
REQUIRE_SENTINEL=1 COVER_BASELINE=review57 node scripts/verify/compare_cover.mjs http://127.0.0.1:4417 patrol60
REQUIRE_SENTINEL=1 COVER_BASELINE=review57 node scripts/verify/compare_cover.mjs --score patrol60
```

最後一行僅從已存的模型遮罩重算。沒有舊版時省略 `COVER_BASELINE`。開啟 `REQUIRE_SENTINEL=1` 會檢查所選固定衛星樣區是否缺少參考網格。報告位置為 `work/landscape/satellite/patrol60/index.html`。各區分別找出僅衛星判水與僅模型判水的最大四向連通區塊，每格 100 平方公尺。缺值不參與連通，框線為北起算像素外框，面積不含框內其他格。有效範圍低於一半時列於最後。差異用於挑選人工複查位置，不會回寫模型或作為實測魚塭範圍。

### P61–P70 地景推估、對照與效能（2026-12-15 本機）

**生成來源**　沿用前述 Mini Taiwan Pulse 公開農漁圖磚、OSM（ODbL）、ESA WorldCover 2021（CC BY 4.0）、農業部 114 年農情調查（政府資料開放授權條款第 1 版）與既有模型地形。未匯入新地籍、光電案場點或 MOA 衍生圖層。全站既有非商業限制仍適用。

- 有道路、WorldCover 有效面積超過選框 80%、穩定水格超過有效格 65%，且模型水面積不到選框 40% 時，也可觸發按需讀取。這項判斷本身不補水。只有自然地景且五份田園圖資都成功時才推估。原有 0102 以外，允許 solar_symbiotic、in_osm 均為真且來源至少 5 公頃的混合偵測區。遇到明示疑似光電、光電重疊、湖泊重疊或山地誤判仍排除。公開圖磚只含部分欄位，缺少旗標不能證明地面無設施。
- 混合區只在模型高程大於 0 且低於 10 m、WorldCover 中心為水且 3×3 至少七格同類處嘗試分池。依既有排除層扣掉已知光電場、保護用地、農地、道路、水渠、建物和既有水面。先排較大池，再補邊角，沿用 4 m 格網及 85 m 群聚限制。含混合候選的批次上限 360 面，其餘仍為 180 面。以局部長支路、池群推算方向。補池只畫材質，不添加養殖設備。七股的光電點位不足以還原外框，未識別的設施仍可能被畫成水。
- 混合作物色差、稻浪、果樹大小、茶行、低樓板紋、森林分布與水下顏色均屬表現手法。保留原有作物來源分級，未新增文旦等地塊認定。港池只平滑相鄰水格的著色深度，等深線與海床未重建。板列沿 OSM 電廠長軸示意，洞區留白。跑道、滑行道標線為示意。
- **驗證來源**　沿用 P60 八處，另取 Earth Search Sentinel-2 L2A 七處各兩期，Contains modified Copernicus Sentinel data (2026)。依 P54 共識規則，兩期需一致；不同水位、濁水、陰影、反光和拍攝時間會造成差異。新增七處共 150,046 / 179,200 格有效。每區 JSON 保存來源 ID、日期、資產位置與投影。只供比對，未將這些網格輸入生成器。WorldCover 僅看一致性。建物、道路及樹點計數與座標檢查無法證明現地完整率。

重跑時使用新的目錄名。已有參考時直接沿用，避免重新搜尋換期。補取單區可加上 `--source-metadata` 指定其原 JSON。P60 原檔留在 patrol60。extended60 為其 26 份樣區複本加 ce4d8c6 獨立建置後生成的 25 份新增樣區。先前未有基準的地點也能以同一網格重算。

```sh
python3 scripts/verify/verify_sentinel_water.py --dates 2 --end 2026-12-15 --output work/landscape/satellite/new-reference \
  --site guishan_island 121.950 24.842 --site xiaoliuqiu 120.370 22.339 --site penghu_bay 119.565 23.571 \
  --site wuci_harbor 120.515 24.269 --site zengwen_estuary 120.110 23.065 --site dadu_estuary 120.536 24.243 --site taijiang_wetland 120.123 23.041
node scripts/verify/verify_taiwan_samples.mjs --dry-run
COVER_RUN=next71 node scripts/verify/verify_taiwan_samples.mjs --models http://127.0.0.1:4417 --report work/landscape/p70/next71.json
COVER_REFERENCE=p69-reference COVER_BASELINE=extended60 REQUIRE_SENTINEL=1 node scripts/verify/compare_cover.mjs --score next71
```

效能測試另開本機 Vite dev（4385）提供 /local-data，模型使用建置後預覽站（4417）。只有同機 Range 測試併發，瀏覽器逐區生成。若未指定 PERF_RANGE_ORIGIN 則略過併發測試。

```sh
PERF_LONG=1 PERF_RANGE_ORIGIN=http://127.0.0.1:4385 PERF_RANGE_USERS=6 node scripts/verify/verify_perf70.mjs http://127.0.0.1:4417 next71
```

### P71 漁電混合區分池

沿用 P61 的來源和排除條件。混合候選批次先在 4 m 網格內縮狹長邊角，合併連續水格，簡化輪廓後再與原區塊相交。依各塊長軸分割，共用約 5 m 示意池埂；面積低於 2,200 m²、寬不足 26 m 或過細長的候選排除。較大分池的群聚中心距改用 132 m，非混合批次維持原規則。這些池界、水色及草帶均為示意，未新增水域界址或設施資料。

### P72 跨區與尺度適應

- **養殖區**　原 P61 的一般養殖與漁電共生水格仍分別判斷資格，合格區一律按 P71 的連通形狀分池。建立既有無名小池的空間索引，每個切割位置採用 300 m 內至少四口形狀規整的鄰池。面積中位數乘 1.45，限制在 4,400–14,500 m² 作為切分參考，並非每口的指定面積。狹長鄰池方向足夠一致時才微調切向。證據不足時用區塊長軸。補出的池不再作為新證據。道路和水渠先切除，套用共同池埂，未新增任何地名特例。
- **低地**　養殖平原占比改以裁切後面積為分母。缺乏大片內陸提示時，至少 12 個不同來源的無名小池且裁切後面積超過選區 12%，才在有 WorldCover 的情況下用既有池界限制邊緣海水連通。海拔低於 −3 m 或已標出的河道、濕地等不適用。兩側有受保護池格、海拔至少 −1 m 且 WorldCover 支持陸地時可補一格岸帶。不改寫原始 DEM。用途是分開模型中的池與海，可能仍有海水誤入。
- **田園與森林**　穩定作物格超過有效格 16% 且全部作物格超過 25% 可觸發 FTW 讀取，僅使用既有田界及有依據的補縫。依實際路寬阻斷跨路連接。小果園按短邊縮放植株與行距，遠景樹冠表現考慮貼圖像素。森林採用距兩個分類格的穩定開闊地訊號限制成熟樹冠擴張。水面著色依網格實體間距衰減，保留中間乾格隔離。
- **新增參考**　沿用 P54 的 Earth Search Sentinel-2 L2A，Contains modified Copernicus Sentinel data (2026)。每區三期、至少兩次有效且多數同意，未補缺值。每區來源 JSON 留於 work/landscape/satellite/ref72。未把獨立比對資料餵回生成器。與舊資料共用 160 × 160 北向網格，只有 1.6 km 方框可計分。採用原有 OSM、ESA WorldCover 與 FTW 授權及全站非商業限制。

```sh
python3 scripts/verify/verify_sentinel_water.py --dates 3 --end 2026-12-15 --output work/landscape/satellite/new72 \
  --site kouhu 120.161 23.567 --site dongshi_pond 120.160 23.468 --site beimen 120.126 23.258 \
  --site fangyuan 120.320 23.926 --site yongan 120.220 22.820 --site linbian 120.505 22.423
node scripts/verify/verify_taiwan_samples.mjs --dry-run --multi-scale
COVER_RUN=next72 node scripts/verify/verify_taiwan_samples.mjs --models http://127.0.0.1:4417 --multi-scale --site dongshi_pond --site yilan_rice --site alishan --site pinglin --site anping
COVER_BASELINE=pre72 REQUIRE_SENTINEL=1 node scripts/verify/compare_cover.mjs --score next72 dongshi_pond yilan_rice alishan pinglin anping
```

重算只選該批實際有遮罩的樣區。參考依 COVER_REFERENCE、s2、p69-reference、ref72 順序讀取，缺檔才使用下一份。精確重建日期可逐區指定原始 JSON 作為 --source-metadata。

### P73 沿海低地和窄池埂

- 延續 P72 的 OSM 無名池界與 ESA WorldCover 2021。僅在沒有大片內陸提示、至少 12 個來源且覆蓋超過選框 12% 的低地保護分支，使用每口池最大裁切片段的中心投票。180 m 內至少三個來源才形成延伸起點。原本兩池正中一格的判斷可獨立使用，但該格不會自行變成延伸起點。
- 候選格在 −1 m 至模型海平面門檻之間。WorldCover 中心及 3×3 至少七格須為森林、灌木、草地、農田或建成區，可混合類別。只沿四向連通的合格格點延伸最多 160 m，阻斷於缺值、濕地、明示水體及深水。只調整生成網格以限制海面漫入，沒有改動來源 DEM。分類日期和實際利用可能不同，不能推論排水或淹水風險。
- 補池沿短邊調節池埂寬度，示意寬度 3–5 m，優先保留約 1.5 個貼圖像素。若截短的一側可能低於 2,200 m² 且原池輪廓規整，保留整口，避免下一步刪掉過小碎片。
- 新保留區佳冬、學甲、四湖沿用 P54 的 Sentinel-2 L2A NDWI 規則，各三個不同日期。Contains modified Copernicus Sentinel data (2026)。來源清單與網格在 `work/landscape/satellite/ref73/`，未參與生成。重建單區可用 --source-metadata 指定原 JSON。新增的前後變化圖只統計有效觀測內水／非水狀態的改變，缺值另計，不把田地和其他陸地之間的變動算成水面差異。

```sh
python3 scripts/verify/verify_sentinel_water.py --dates 3 --end 2026-12-15 --output work/landscape/satellite/new73 \
  --site jiadong 120.546 22.417 --site xuejia 120.158 23.239 --site sihu 120.165 23.636
node scripts/verify/verify_pond_recovery.mjs
node scripts/verify/verify_cover_gaps.mjs
COVER_RUN=next73 node scripts/verify/verify_taiwan_samples.mjs --models http://127.0.0.1:4417 --report work/landscape/p73/next73.json
COVER_BASELINE=paired73 REQUIRE_SENTINEL=1 node scripts/verify/compare_cover.mjs --score next73
```

### P74 海岸與低地水面

- 以原有 ESA WorldCover 2021 v200（CC BY 4.0）四張原始分類圖重建水體與有效區位元圖。範圍沿用 build_worldcover.py 的本島及離島圖幅，z12 每磚 1024 × 1024，地面取樣約 9 m，沒有提高原始觀測解析度。其他地景繼續使用原有 384 × 384 類別圖。
- 另以 [Earth Search Sentinel-2 L2A](https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a) 的 2025 年下半年西部晴空場景輔助。Contains modified Copernicus Sentinel data (2025)。[Copernicus Sentinel 使用條件](https://dataspace.copernicus.eu/terms-and-conditions)。以 50QRL（12/30）、50QRM（11/22）、51QTG（11/05）、50QRK（10/16）順序取首個有效值，完整識別碼與公開 COG 路徑見 build_watercover.py。排除圖幅不完整的 50QRM 10/14。只採 SCL 4、5、6 且綠光和近紅外光均有效的格子，B03 > B08 表示水面候選。未將 2026 年評測影像、座標或分數寫入圖磚。屬同一感測器跨期檢驗，會受到相同光譜偏差影響。
- 原分類出現水面才讀取 watercover.pmtiles。有效光學訊號及舊分類權重為 4 比 1，採較小平滑範圍保留池岸。沒有晴空觀測時沿用較寬的 WorldCover 鄰域，缺值不投票。分類僅供顯示，季節排水、水田、陰影、混濁、濕地、光電板及潮汐都可能造成誤差。
- 海側候選另存於原有 OSM 地景圖磚（© OpenStreetMap contributors，ODbL）。只取可閉合海岸線外側約 2 km 的帶狀範圍。新增海面不作為省略原有港池外框的證據。新海面須有高水面支持度、0 到 24 m 內的地形且避開道路與建築緩衝。內陸補色只處理 −4 至 6 m 間且模型表面無水位的低地，排除已知建物、道路及既有水體範圍，保留水渠。補色不產生魚塭地籍、設備或實測水深。顯示網格的淺岸會依判讀結果抬升，來源高程未改寫。
- 驗證維持同一 1.6 km、北向 160 × 160 格、同日期的有效觀測。合併 IoU 將各地交集格數加總後除以聯集總數，各地平均為每處 IoU 的算術平均。75% 達標數直接以原始格數判斷。沒有聯集的地點不計入分母。分數由模型水面和田園水色取樣，非逐張成品像素或現勘精度。

已備妥原始檔時，兩個水體建置命令可省去 --fetch。OSM 地景圖磚另需先備妥 P58 的來源和中間檔。

```sh
python3 scripts/p1/build_landscapes.py
python3 scripts/p1/build_worldcover.py --water --fetch
python3 scripts/p1/build_watercover.py --fetch
node scripts/verify/verify_worldcover.mjs
node scripts/verify/verify_sea.mjs
node scripts/verify/verify_cover_gaps.mjs
npm run build
```

補池的推估邊線每 15 m 以內取樣，按邊長加權，若外環超過六成有連續高水面訊號，採共用的 2 m 示意池埂，低解析度至少 1.5 貼圖像素。其他補池保留原有依短邊估算的 3–5 m 寬度。柔化草岸的暈染不作為整片陸地的依據。這套規則不修改來源向量池界。

本輪本機重算已存遮罩可用下列命令，基準與結果目錄須分開。

```sh
COVER_BASELINE=patrol73 REQUIRE_SENTINEL=1 node scripts/verify/compare_cover.mjs --score paired74 \
  dongshi_pond qigu annan linbian yongan kouhu taijiang_wetland beimen zengwen_estuary tamsui \
  budai kaohsiung_harbor anping fulong magong guishan_island wuci_harbor penghu_bay xiaoliuqiu \
  dadu_estuary jiadong fangyuan xuejia sihu
```

### P76 全臺視覺巡檢與離島地形

- 沿用同一份 OSM 閉合海岸線（© OpenStreetMap contributors，ODbL），依島嶼外框打包 [Mapzen Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) Skadi 一角秒資料。來源為 N26E119、N26E120、N25E119、N22E121，涵蓋馬祖部分島嶼、綠島、蘭嶼等地。資料格式與[署名要求](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)依上游說明。Global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey. Global ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration. 此處另使用 GEBCO 2025 既有海床。Skadi 是綜合高程產品，非最新測量的裸地或海圖。
- 只在既有檢測判定缺乏精細陸地高程、完整取樣範圍位於補片內時改用。8 組緩衝區共用約 814 KiB 的 island-relief.bin，北起逐列，以小端序分米儲存。岸線附近以離岸距離補坡，逐漸混合海床，無法推論真實水深；超出範圍或補片讀取失敗時沿用原始圖磚。龜山島既有資料優先。
- 樹冠資料完全未涵蓋的選框，才使用 ESA WorldCover 2021 v200（CC BY 4.0）3 × 3 格至少七格一致的林地。位置與 5–14 m 樹高是模型推估，經建物、道路、步道、水體和部分土地用途排除，再依地表和田園遮罩過濾。來源圖磚在涵蓋區內失敗時不以此機制補樹。
- 大於或等於 1 公頃的湖庫、大河等水面，以岸距控制光學深淺和高光，不改原始水位或水域形狀。混合地景在具有分類與足夠建物、耕地或養殖區證據時，自動套用有地表分色的主題。分享設定及指定主題仍優先。海岸線外不再從光學水體自行推估池塘；已連海、有 2025 年晴空支持的低地才參與海面延伸。
- 新增四處跨期對照，生成輸入與 2026 年參考影像分離。Contains modified Copernicus Sentinel data (2021, 2025, 2026)。第一個候選點 120.527, 24.353 在有效觀測中全為海水，保留 dajia76 原檔，另取海陸交界 dajiashore76。這次新增樣區供沿海測試，不能代表所有台灣地景。水體 IoU 不衡量林地、建築、色彩或魚塭語意。

在專案根目錄準備好原有 shore.jsonl 後，可重建補片及另存新一輪對照。正式巡檢時確認四組參考檔在 blind76，或以 COVER_REFERENCE 指向新資料夾。

```sh
python3 scripts/p1/build_island_relief.py --fetch
python3 scripts/verify/verify_sentinel_water.py --dates 3 --start 2026-01-01 --end 2026-12-15 \
  --output work/landscape/satellite/new76 --site dajiashore76 120.574 24.36 \
  --site donggang76 120.451 22.459 --site eluanbi76 120.853 21.908 --site yonganport76 121.014 24.988
npm run build
# 另一終端機以 npm run preview -- --host 127.0.0.1 --port 4417 啟動本機預覽
COVER_RUN=next76 COVER_VIEWS=1 node scripts/verify/verify_taiwan_samples.mjs --models http://127.0.0.1:4417 --report work/landscape/next76.json
COVER_BASELINE=base76 REQUIRE_SENTINEL=1 node scripts/verify/compare_cover.mjs --score next76
```

## 車站出入口與地下構造（2026-12-22）

- `data/transit.pmtiles`（遠端 v6）的 `entrance`、`lift`：© OpenStreetMap contributors（ODbL），輔以臺北市資料大平臺「[臺北捷運車站出入口座標](https://data.gov.tw/dataset/128428)」與「[出入口無障礙電梯、無障礙坡道 GPS 座標](https://data.gov.tw/dataset/128414)」（政府資料開放授權條款第 1 版）。共 706 個出入口、174 座電梯；其中 519 個通往地下，95 個有實測的下樓方向。
- 兩邊都有的出入口採 OSM 位置，官方點只補 OSM 沒有的。桃園捷運的官方座標只到小數三位（約 100 m），不用來定位。
- 沒有方向資料的出口依人行道方向推定，頂棚、寬度與踏階為示意；踏階刻意放大。高架站不畫往下的樓梯。沒有開放座標的車站不會出現出口（例如桃園 A8、A18）。
- `web/gen/buried.json`、`web/gen/buried-ways.json`：OSM 標示完全在地下的 76 處構造與 3,157 條通道，供網站略過，由 `scripts/p1/build_buried.py` 產生。只標 `layer=-1` 的一般住宅不算。

## 街道設施與機場陸側（2026-12-22）

- `data/streetscape.pmtiles`（遠端 v6）：© OpenStreetMap contributors（ODbL），由 `scripts/p1/build_streetscape.py` 從臺灣 PBF 抽出停車場、機車停車區、圍牆圍籬綠籬、校門柵欄、遊戲場、涼亭、長椅、反射鏡、水閘門、基地台、水塔、塔台、計程車招呼站、行人地下道、單株樹與行道樹列、學校範圍。
- 位置與走向取自地圖；車輛、停車格線、機車、遊具樣式、沒有標高的塔與學校矮牆為示意，依座標固定亂數，同一地點每次相同。路邊機車與汽車只出現在有建築的地方道路，不代表實際停車狀況。
- 機場航廈的臨街面依「背向停機坪」判斷，沒有停機坪資料時改用滑行道與跑道。玻璃、雨遮、門與屋頂機具為示意。
- 建物外框周圍 3.5 m 畫成硬鋪面，讓相鄰房屋共用巷弄地面；這是視覺推估，不是地籍或鋪面資料。
- 建築立面與屋頂（`web/facades.js`）依建物編號、樓高、平面大小決定，為臺灣常見樣式的示意：鐵窗公寓、陽台、橫帶窗、直條窗、一樓店面、低矮長型廠房、廟宇牆面。與鄰棟相貼的側牆不開窗。招牌只畫無法辨讀的筆畫，不對應真實店家。
- `web/station-names.json`：561 個車站名稱與位置，取自同一份 OSM 車站資料（ODbL），用來替座標選點命名。

### 六處新地標（`web/places/heritage.js`）

- 位置、方向與外框：國土測繪中心正射影像（WMTS `PHOTO2`，只供核對，影像不入庫）與 OpenStreetMap（ODbL）。
- 外觀參考：維基共享資源照片（CC BY-SA／CC BY／公有領域），只供參考、不入庫；得月樓高 11.26 m、龍騰斷橋拱跨 9.14 m 取自中文維基百科條目。
- 示意部分：龍騰斷橋被樹冠遮住，殘存橋墩的數量與形狀為示意；安平古堡城臺階梯位置、各處建物高度（得月樓除外）為估計。
- 虎尾糖廠煙囪已於 2024 年地震斷裂，且查不到現況與確切位置，因此不畫。

八處重做的地標（`web/places/revised.js`：高跟鞋教堂、莒光樓、內灣、勝興、赤崁樓、紅毛城、射日塔、宜蘭設治紀念館）：外框取自 OSM 並以正射影像核對，外觀參考中文維基百科條目首圖（維基共享資源，照片不入庫）。勝興車站移到正射影像上的站體位置。

### 山城房屋與水湳洞選煉廠遺址（`web/settlements/`、`web/places/smelter.js`，2026-12-23）

- 九份・金瓜石・水湳洞、奮起湖：房屋的位置、長寬、方向與屋頂色系，以及九份的墓座位置，判讀自國土測繪中心正射影像（WMTS `PHOTO2`，圖磚標示 2024／2025 年，影像不入庫）。看得到屋頂的九份 2,901 棟、奮起湖 165 棟；其餘九份 981 棟、奮起湖 42 棟是依周圍補上的推估（資料裡 `fit` 為 0）。樓層與屋頂形式都是推估。
- 霧臺、平溪：建物外框沿用圖磚，只有屋頂色系讀自同一份影像。
- 水湳洞選煉廠遺址：平面位置量自同一份影像；高度由兩張維基共享資源照片（CC BY-SA 4.0，不入庫）反算，西北側廠房的高度是推估。
- 國土測繪中心的公開說明沒有寫這類量測結果的再散布條件（2026-12-23 查）。只關顯示開關不會移除檔案；要整批拿掉時，做法見 `docs/VISUAL.md`。

### 大學與車站周邊（`web/campuses/`，2026-12-23）

- 街屋臨街位置與樓層：各縣市政府門牌坐標資料（政府資料開放授權條款第 1 版）。資料集編號：臺南 120044、臺北 155472、新北 168887、桃園 157689、新竹市 157547、彰化 170727、嘉義縣 172873、高雄 177859、屏東 170847、花蓮 175221、臺東 165619。臺中、嘉義市、宜蘭、基隆沒有使用門牌。門牌點視為門口，分戶線與進深是推估；沒有樓層門牌的街屋，樓數也是推估（`houses` 第二欄為 0）。
- 校區範圍：內政部國土測繪中心「各級學校範圍圖」（政府資料開放授權條款第 1 版）。
- 校舍輪廓：© OpenStreetMap contributors（ODbL）與 Overture Maps 2026-11-18.0。
- 校舍樓層：國立成功大學財產組建物面積明細表（公開文件，2026-09-02 列印），逐棟來源寫在 `scripts/campus/facts/ncku.json`。其他學校採校方公開的防護清冊、統計年報、校史與館舍網頁，每筆網址寫在 `scripts/campus/facts/` 同名檔案。
- 屋頂顏色、樹冠位置與大小、鋪面與草地範圍：量自國土測繪中心正射影像（WMTS `PHOTO2`，圖磚標示 2023–2024 年，影像不入庫）。樹高由冠幅換算，不是實測。這類量測結果的再散布條件與山城房屋相同，尚未得到書面說明。
- 外牆顏色：依成大虛擬校園導覽與維基共享資源照片目視判讀，照片不入庫。
