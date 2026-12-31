# 來源核對順序

從 repo 根目錄讀 docs/building-evidence/SOURCES.md 和 research.json，執行 `python scripts/building-evidence/run.py --research` 更新本機 HTTP 證據。核對回應內容、檔名、標籤和雜湊。下載日期和拍攝日期分欄，日期未知就留空。

1. web/data-sources.json 決定 PMTiles 版本。work/evidence/tiles.json 是本次輸入指紋。census.mjs 核對全臺 z14，接縫數是候選。scripts/campus/inventory.py 說明舊排序。
2. scripts/campus/facts/*.json、web/campuses/、web/settlements/ 和 web/landmarks.json 優先。用 `node scripts/building-evidence/review/reference.mjs` 比對來源建物 ID、校方樓層與 WorldCover。OSM 和 Overture 可能同源。
3. 查臺中 158889、臺北 151936、155472、全臺 35430，先讀授權和座標系再測外鏈。投影用 web/gen/geom.js 的 tmerc。離島門牌先依檔案確認 119/121 分帶，不能整批套用 3826。
4. 合法航照沿用 scripts/campus/frame.py 的 Frame.photo() 去除周圍留邊，先核對至少一個固定地標及道路轉角。以牆腳比對足跡，屋頂可能因視差錯位。街景要有日期、位置和可用權利。高度差不能直接用單張投影、陰影或門牌最大樓層推整個基地。
5. ESA 2021 是粗略分類。樹冠遮蔽或建成區空格只列線索。20 m DTM 支援地形趨勢，不能量樓高、門檻或判定單棟懸空。JMA 雲圖不作建築證據。
