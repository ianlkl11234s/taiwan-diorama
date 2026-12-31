---
name: taiwan-landmark-modeling
description: 在 taiwan-diorama 研究、新建、精修具名臺灣地標或驗收多視角。支援名稱、縣市、鄉鎮市區、類型、座標、批量、下一批與中斷續跑。適用於專屬模型及其 footprint，不處理一般街屋、交通或水體。
---

# 台灣地標工作室

在 repo 根目錄操作。先看 git status、分支、現行規範及 docs/landmark-studio/HANDOFF.md。與其他工作樹隔離。預設只改四個 landmark-studio 目錄與本技能。除非任務授權，不推送、發布或合併。

1. 判斷研究、製作、精修或單純驗收，將地點條件傳給下方工具。確認產物及狀態。已建模者轉精修或略過。
2. 讀 references/research-workflow.md，核對三套資料、位置與現況。收集不同角度，逐項按 references/licensing.md 標來源與用途，缺資料留空。只盤點時到此，更新 catalog 與缺口。
3. 按 references/geographic-integration.md 比對實際輪廓、地形、周圍建物與方向。寫研究紀錄，拆解比例、層次、屋頂與可省略細節。參考 references/modeling-guidelines.md 選元件並實作。每次只處理選中的 ID。
4. 純驗收從此開始。依 references/visual-validation.md 生成真實街區、截圖、逐張判讀、修正重跑及效能對照。保留失敗原因。不得把模型渲染當成實景參考。
5. 更新 catalog、研究、檢查紀錄、待辦及交接。存一筆 checkpoint 後再處理下一件。用 git diff 核對範圍。預覽通過不等於正式整合。

## 選取與續跑

    python .agents/skills/taiwan-landmark-modeling/scripts/select.py --help
    python .agents/skills/taiwan-landmark-modeling/scripts/select.py --county 臺南市 --district 中西區 --mode review
    python .agents/skills/taiwan-landmark-modeling/scripts/select.py --near 121.515 25.043 --mode research -n 3
    python .agents/skills/taiwan-landmark-modeling/scripts/select.py --mode next -n 5 --batch wave2
    python .agents/skills/taiwan-landmark-modeling/scripts/select.py --batch wave2 --done ID --stage researched
    python .agents/skills/taiwan-landmark-modeling/scripts/select.py --batch wave2 --resume

批次鎖定有序清單。resume 從未完成項繼續，先看該模型檔、研究、截圖與上次 stage。建模後繼續驗收，用 finished 結束本批工作，不表示已達 verified。工作目錄丟失時依已提交 catalog 狀態建立新批次。自動選取不代替人工查核。
