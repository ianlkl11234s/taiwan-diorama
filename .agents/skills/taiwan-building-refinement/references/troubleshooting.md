# 續跑與故障排除

- 連線失敗先看 research.json、data-sources.json 和 Cloud 網域政策。403 只記錄並轉做合法快取，禁止關 TLS 驗證。PMTiles 版本變更先把舊 work/evidence 移至封存目錄，再按 manifest 取新版。高程服務無版號，更新時也封存舊 terrain。
- Node 須支援 JSON import attributes，依 package-lock 安裝。先停自己開的 lab 才重建，避免改變執行中資產。4379 只綁本機。--running 僅連已按目前版本建好的隔離 lab。建置錨點不符先檢視 diff 和 handoff，勿對正式檔直接搜尋取代。
- 無 WebGL2 時確認 chromium 和 Mesa。CLI 使用 surfaceless GL-EGL，系統可回退到 SwiftShader。看 perf.json 的 gpu。軟繪可能需要數十秒。超時先查瀏覽器錯誤與圖磚，修復後加 --resume。
- 續跑依 work/evidence/runs/類型/框名/checkpoint.json。結果不完整、來源變更、相機或生成器更新就重排。Git 只記範圍和摘要。新機沒有原始候選和畫面時重新產生，不將舊摘要當作檔案。
- 原始 v7、Worker 裁切片、校園替換、山城與地標套用後的筆數不同。校園 lot 缺原始 ID 時只用局部索引與座標。若懷疑地標被遮，核對 placePlan.covers、lm、hip、t、手工樓高與細修資料。

- 產生器判無陸地時 QA 模式只讀原磚中心並留下 partial。--resume 不會重複已記錄的相同 partial。新地形到位後封存 terrain，針對該框省略 --resume 強制再查。視覺模式不能把這種情況當作完成。
- 問題狀態表先產於 work/evidence/report。只有完成核對的同一版本才能同步到 docs。驗收畫廊與 ZIP 留本機。若站上圖資版號或檔名相同但已更新，封存舊輸入並重新抓取，不能依賴檔名判定新舊。
