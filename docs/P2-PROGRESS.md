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
| 2 | JS 生成器（worker）＋測試頁 | 進行中 |
| 3 | 網頁接線：靜態模式自由選地點、生成、地名搜尋、瀏覽器收藏、分享連結、錯誤提示 | 待做 |
| 4 | 比對腳本 `scripts/p2/verify.py`＋5 地點比對、截圖、時間 → `docs/P2-VERIFY.md` | 待做 |

## 接續

- 看 `git log --oneline` 最新幾筆與本表狀態，從第一個不是 ✅ 的階段接著做。
- 本機測試：`python3 scripts/serve.py --port 4384` 後開 `http://127.0.0.1:4384/web/`（靜態模式測試：同一個伺服器，backend.json 改不了，所以用 `?static=1`）。
