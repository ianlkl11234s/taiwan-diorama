# P2 瀏覽器生成：進度

> 目標：GitHub Pages 測試站上，任何人框一塊地點，在自己的瀏覽器生成模型，不需要後端。
> 資料：R2 上的 P1 四份（`data.itsmigu.com/diorama/v1/`）＋高程 `tiles.itsmigu.com/bathy`（terrarium，z13）。

## 做法

- `web/gen/`：把 `scripts/01_build_pack.py` 的流程改寫成 JS，在 Web Worker 裡跑（`worker.js` 入口，`build.js` 主流程，`sources.js` 讀圖磚，`geom.js` 幾何工具，`tmerc.js` 投影）。產出和 Python 資料包相同的結構，直接交給現有 viewer。
- `web/landmarks.json`：地標表（101 竹節）與地區預設（路名路幅），Python 與 JS 共用。
- 頂樓水塔與加蓋改成「每棟一個亂數序列」（種子＝全域種子＋重心取整＋高度，mulberry32），Python 與 JS 相同，與建物先後無關。

## 階段

| # | 內容 | 狀態 |
|---|---|---|
| 1 | landmarks.json、Python 抽籤改每棟獨立亂數 | ✅ |
| 2 | JS 生成器（worker）＋測試頁 `web/gen/test.html` | ✅ |
| 3 | 網頁接線：靜態模式自由選地點、生成、地名搜尋（placenames.json＋地標表）、瀏覽器收藏（localStorage，可刪）、分享連結、錯誤提示（海上、未涵蓋、邊長、網路） | ✅ |
| 4 | 比對腳本 `scripts/p2/verify.py`＋5 地點比對、截圖、時間 → `docs/P2-VERIFY.md` | ✅ |

## 結果摘要

- 5 個地點建物、101、廟、高架、水體逐一相同；道路段數 −0.4～−1%（總長 ±0.03%）；樹點 ±2%；水塔 99–100%、加蓋 97–100% 位置相同。
- 高程陸地平均絕對差 0.3–3.2 m（z13 圖磚對 20 m DTM），近岸海底較淺；細節見 `docs/P2-VERIFY.md` 文末。
- 生成時間：冷開 1.3–1.7 秒、暖快取 0.2–0.6 秒；另 3 個從沒抓過的地點 1.3–1.5 秒（目標 ≤ 15 秒，只測 Chrome）。
- 同一地點連跑 4 次結果雜湊相同；金門、澎湖、馬祖可生成並標「未涵蓋」（馬祖另標地形只有 GEBCO）。
- 已實測：內附地點（?pack=）、後端模式、收藏切換與刪除後重新整理、分享連結（含邊長超出自動改回）、海上、網路失敗後重試。
- 截圖：`renders/preview/r8_compare_overview.png`（同角度 Python／瀏覽器並排）、`r8_overview_ui.png`（介面與邊界情況）。

## 還沒做／留給下一輪

- 內附四個地點（`data/packs/`）仍是舊的 Python 資料包（舊的屋頂亂數規則），網站照常能開；要不要改成也在瀏覽器生成、或重建一次，待決定。
- three、pmtiles 等程式庫仍從 jsDelivr 載入（P3 再打包）。

## 接續

- 看 `git log --oneline` 最新幾筆與本表狀態，從第一個不是 ✅ 的階段接著做。
- 本機測試：`python3 scripts/serve.py --port 4384` 後開 `http://127.0.0.1:4384/web/index.html?static=1`（`?static` 讓本機也走瀏覽器生成；GitHub Pages 上 backend.json 本來就是 api:false，不需要）。
- 重跑比對：`python3 scripts/p2/verify.py`（全部，約 2 分鐘）、`--only jiufen`、`--shots-only`（只拍同角度截圖）、`--doc-only`（只重寫文件）。需要 agent-browser 與上面的本機伺服器。
