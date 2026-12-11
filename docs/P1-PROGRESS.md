# P1 預烤資料進度

> 自動產生（`scripts/p1/run.py` 每完成一個階段重寫）。最後更新 2026-12-11T23:54:38。
> 範圍：全臺，z12 區塊 528 格。工作目錄 `work/p1/`（不進 git），輸出在 `work/p1/out/`，**不上傳 R2**（上傳要站主同意）。

## 接續指令

```bash
python3 scripts/p1/run.py            # 全部階段；已完成的自動跳過，每批最多約 8 分鐘
python3 scripts/p1/run.py --status   # 只看進度
python3 scripts/p1/verify.py         # 5 個地點比對（輸出 docs/P1-VERIFY.md）
```

重做：各階段驗證過的中間檔（區塊 GeoJSONSeq、樹冠 sqlite、OSM 分層檔）會在打包完成後刪除、只留 `.done` 標記，所以改了規則要重做時，刪掉 `work/p1/` 整個資料夾重跑（全部約 7 分鐘）。全臺成品已在時，`--pilot` 會拒絕執行（免得蓋成試點範圍）。

實測耗時（2026-12-11，M3 MacBook、2 路平行）：OSM 讀檔＋分層約 1 分鐘、建物 528 區塊約 2 分鐘、樹冠約 30 秒、三份打包約 2.5 分鐘、地名 1 秒；全部約 6–7 分鐘。驗證 5 個地點約 1.5 分鐘。

## 階段進度

| 階段 | 進度 | 說明 |
|---|---|---|
| blocks | 528／528（完成 2026-12-11T17:35:08） | z12 區塊清單（DTM 有陸地的格；只有臺灣本島） |
| osm | 4／4（完成 2026-12-11T17:50:24） | 全臺 pbf 讀兩次＋湖泊池塘檔 → 五層 GeoJSONSeq |
| buildings | 528／528（完成 2026-12-11T17:50:24） | 逐區塊合併 z16 建物碎片 |
| canopy | 528／528（完成 2026-12-11T17:50:24） | 逐區塊切 z14 樹冠高 PNG |
| gazetteer | 1／1（完成 2026-12-11T18:01:27） | 地名索引 |
| tiles_buildings／tiles_osm／tiles_canopy | 1／1（完成 2026-12-11T17:49:31）／1／1（完成 2026-12-11T17:38:18）／1／1（完成 2026-12-11T17:47:50） | tippecanoe／pmtiles 打包 |
| official／buildings_v2／tiles_buildings_v2 | 1／1（完成 2026-12-11T23:54:13）／528／528（完成 2026-12-11T23:26:50）／1／1（完成 2026-12-11T23:49:33） | 建物 v2：臺中改用官方建物（`work/p1/out_v2/`，規則見 notes/DECISIONS.md 第十輪） |

磁碟：工作目錄 640.9 MB，輸出合計 234.7 MB，可用 17.4 GB（2026-12-11T23:54:38）。

## 四份輸出

| 檔案 | 內容 | 筆數 | 大小 | 來源與授權 | 產生時間 |
|---|---|---|---|---|---|
| `buildings_z14.pmtiles` | 建物（圖層 buildings）：z16 碎片合併後的完整 footprint，z14 單一層級、不切邊（`--no-clipping`）、每棟有全域唯一 id；屬性 h（m）、f（樓層）、src、t（廟宇名）、bp（OSM 有高度的 building:part 數） | 1506173 棟 | 41.8 MB | GlobalBuildingAtlas（TUM，CC BY-NC 4.0）＋OSM＋內政部實價登錄（經 Pulse `buildings_value_taiwan.pmtiles`）；廟宇標記來自 OSM（ODbL） | 2026-12-11T17:49:31 |
| `osm_z14.pmtiles` | 圖層 roads（不切邊）、temples、building_part（不切邊）、landuse、water（切邊，同 id 碎片要合併） | 道路 807894、分區 125812、水體 111319、廟宇 6442、分段 171 | 57.4 MB | OpenStreetMap `taiwan-latest.osm.pbf`（2026-06-22，ODbL，© OpenStreetMap contributors）；水體另含 lakes_ponds_osm（OSM 衍生） | 2026-12-11T17:38:18 |
| `canopy_z14.pmtiles` | 樹冠高灰階 PNG（像素值＝公尺，0＝無資料／無樹），z14、256 px，只存有值的圖磚 | 7725 張 | 132.9 MB | Meta／WRI High Resolution Canopy Height（CC BY 4.0），`canopy_height_taiwan_10m.tif` | 2026-12-11T17:47:50 |
| `placenames.json` | 地名索引（依正規化鍵排序，可前綴二分搜尋；另有別名索引） | 37268 筆（其中 OSM 補行政區 393 筆） | 2.6 MB（gzip 655.1 KB） | 內政部地名資料（地標、聚落、自然地理、行政區域，src=moi），政府資料開放授權條款第 1 版；縣市、鄉鎮市區地名點（src=osm）OpenStreetMap，ODbL | 2026-12-11T18:01:27 |

## 規則與取捨

- **涵蓋範圍**：建物與樹冠來源都從東經 120.0° 起，DTM 也只有本島，所以**澎湖、金門、馬祖未涵蓋**（不是沒有建物）；OSM 與地名是全範圍。
- **建物合併**：每個 z12 區塊外擴 400 m 讀 z16 碎片，照 `01_build_pack.py` 的規則合併（同屬性 h、f、src、v 一組 union，多片時 ±0.35 m buffer 閉合切縫，面積 < 4 m² 丟掉），重心落在本區塊的才收（跨區塊的建物只會被收一次）。`v`（價值）只當合併鍵、`ps`、`nm` 不輸出。不做簡化與裁切，瀏覽器端裁到方框後再照原規則簡化。碰到外擴邊界、重心又在本區塊（可能被截斷）的建物數：0（有這種建物的區塊會自動加大外擴到 1200／3000 m 重做；這次有 2 個區塊加大過）。
- **道路**：`01_build_pack.py` 一定會丟掉的（施工、月台、室內、area=yes、不在寬度表的等級）先丟；隧道與人行道保留標籤，由瀏覽器照同一套規則判斷。
- **地面分區**：只留會被分成 green／paved 的面，保留原始 leisure／landuse／natural／amenity／highway／place 讓瀏覽器重算分類（和 `01_build_pack.py` 同一套）。
- **地名**：來源有 20209 筆沒有經緯度（多是地名辭書條目、行政區），6180 筆同名同點重複，都沒收進來；不自行補座標。連江縣地名檔沒有座標、街道檔沒有座標，未納入。別名放在 alias 欄（| 分隔），另有已排序的 alias_index。
- **地名：OSM 補行政區**：內政部的縣市、鄉鎮市區大多沒有座標，改從 OSM place 節點（city／county／town／suburb、名稱以縣市區鄉鎮結尾）補，座標照 OSM、不推算；所在欄由 OSM admin_level 4 行政界判斷（縣市本身不標）。OGR 讀不到行政界關聯的 label／admin_centre 成員，所以只用 place 節點。去重：(1) 內政部已有正規化後同名、相距 3 km 內的 → 用內政部那筆；(2) OSM 同名、所在縣市相同 → 留一筆（有 admin_level 標籤者優先，其次 OSM id 小者）。22 個縣市都有；村里先不做。
- **搜尋正規化**（P2 前端用同一套，也寫在索引的 `_doc`／`normalize`）：NFKC（全形英數、全形空白轉半形）→ 去掉所有空白 → 「台」換「臺」→ 英文小寫。rows 依正規化鍵排序（key 欄只在與 name 不同時有值）。建議排序：名稱完全相同 → 名稱前綴命中（別名命中排後）→ 行政區 → 名稱短者。查詢結果見 P1-VERIFY.md。
- **圖磚裡少掉的幾筆**：全檔不重複 id 數和分層統計對過——建物、廟宇、building:part、水體完全相同；道路少 3 筆（長度不到 1 cm 的退化線段）、地面分區少 4 筆（面積 0 的農地），tippecanoe 丟掉，`01_build_pack.py` 本來也會濾掉（線 < 1 m、面 < 20 m²）。
- **feature id**：OSM way → 2×id、relation → 2×id＋1；湖泊池塘檔 2^51＋序號；建物（區塊 x×4096＋y）×10^6＋序號。都小於 2^53。
- **DEM 不在這四份裡**：瀏覽器用既有的 `tiles.itsmigu.com/bathy` terrarium 圖磚；驗證時水位、海、跨水橋仍讀原 DTM（見 P1-VERIFY.md）。
