# 續跑與故障排除

- 連線失敗先看 research.json、data-sources.json 和 Cloud 網域政策。403 只記錄並轉做合法快取，禁止關 TLS 驗證。PMTiles 版本變更先把舊 work/evidence 移至封存目錄，再按 manifest 取新版。高程服務無版號，更新時也封存舊 terrain。
- Node 須支援 JSON import attributes，依 package-lock 安裝。先停自己開的 lab 才重建，避免改變執行中資產。4379 只綁本機。--running 僅連已按目前版本建好的隔離 lab。建置錨點不符先檢視 diff 和 handoff，勿對正式檔直接搜尋取代。
- 無 WebGL2 時確認 chromium 和 Mesa。CLI 使用 surfaceless GL-EGL，系統可回退到 SwiftShader。看 perf.json 的 gpu。軟繪可能需要數十秒。超時先查瀏覽器錯誤與圖磚，修復後加 --resume。
- 續跑依 work/evidence/runs/類型/框名/checkpoint.json。結果不完整、來源變更、相機或生成器更新就重排。Git 只記範圍和摘要。新機沒有原始候選和畫面時重新產生，不將舊摘要當作檔案。
- 原始 v7、Worker 裁切片、校園替換、山城與地標套用後的筆數不同。校園 lot 缺原始 ID 時只用局部索引與座標。若懷疑地標被遮，核對 placePlan.covers、lm、hip、t、手工樓高與細修資料。

- 產生器判無陸地時 QA 模式只讀原磚中心並留下 partial。--resume 不會重複已記錄的相同 partial。新地形到位後封存 terrain，針對該框省略 --resume 強制再查。視覺模式不能把這種情況當作完成。
- 問題狀態表先產於 work/evidence/report。只有完成核對的同一版本才能同步到 docs。驗收畫廊與 ZIP 留本機。若站上圖資版號或檔名相同但已更新，封存舊輸入並重新抓取，不能依賴檔名判定新舊。

- 出現 Unverified correction 時，先看 changed 欄位。base 表示母棟原環不再相符，from 表示加蓋環改變，tanks 表示設備改變。索引重排只接受原物件本身。禁止硬改候選索引、放寬輪廓匹配或略過保護。可單獨重現 f011:2955、f264:566。
- 旗山 f009 的案例顯示，另一棟程序坡頂交集無法閉合時整個 viewer 可能失敗。第二輪 Vite 測試入口只針對這種閉環錯誤保留該棟原屋頂，丟棄本次坡頂所有片段，兩版記錄必須一致。此回退不能用在校正 overlay 本身。

## 跨框故障與遮蔽

- cohort 拍攝遇到選配坡頂的 SweepLine tree 找不到線段時，先確認堆疊落在 ridge。等拍攝結束後，改用 `python scripts/building-evidence/cohort/retry.py --resume`。它核對原相機及回退版兩種指紋，僅跑缺漏。不把錯誤捕捉擴及支撐校正或 Worker 資料。查看 pitchSkips 及重拍結果。更新生成器時要重跑預選。
- 看到幾個像素的差異，先檢查是否只是陰影或別棟的變動。82° 同圖或肉眼無法分辨時暫緩。用 `python scripts/building-evidence/cohort/context.py --reverse f064-7463` 補拍，無變化會非零退出，前後 PNG 仍保留。每次可只指定一筆，避免其中一筆被擋而中止其他補拍。
- `python scripts/building-evidence/cohort/isolate.py` 另以原包母子棟和設備單獨驗證，接著 `node scripts/building-evidence/cohort/intersections.mjs` 計算原始鄰棟投影交集。分離圖缺鄰房及道路，平面相交也無法證明體積衝突。需以原框判讀為準，不能因分離圖明顯就直接解除暫緩。
- 兩階段封存後以 `python scripts/building-evidence/cohort/index.py` 和 `python scripts/building-evidence/cohort/check_index.py` 產生與驗證本機索引。可搜尋每筆並點開原圖。交付前檢查所有路徑、雜湊與人工意見。
