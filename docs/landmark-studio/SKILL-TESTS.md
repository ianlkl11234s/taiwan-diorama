# taiwan-landmark-modeling 實測

未找到 skill-creator 安裝或驗證器。使用 repo 內工具直接檢查 YAML、引用檔與實際執行結果。這個工作階段的技能目錄在啟動時建立，未測新對話的自動觸發，不能以選取工具通過推論已自動觸發。

## 製作流程

以下是模型完成前的命令與行為。工作室主檔現已記錄模型版號，重做 A 或 C 應加 `--mode review` 或 `--mode refine`，不能再次當新作。工具位於 `.agents/skills/taiwan-landmark-modeling/scripts/select.py`。

|情境|初次選取|實際結果|
|---|---|---|
|A 新作|--name chengen --batch a|臺北府城北門。地名偏在道路，重新對準主體。建立券洞、磚樓及屋脊，背坡法線修正後重拍|
|B 精修|--mode refine --name gate --batch b|保留迎曦門 ID。調整券洞方向、兩側門廊與重檐，驗收無雙重生成|
|C 同類批次|--type J -n 3 --batch c|白沙岬、鵝鑾鼻、三貂角。共用燈室、圍欄與塔身，分別處理磚底、腰線和入口|
|D 中斷續跑|--batch c --done baisha --stage finished，再以另一程序 --batch c --resume|只出現 eluanbi、sandiao。繼續建模時保留已完成的白沙岬。再以測試程序逐項驗證模型檔位元組不變，不能重開同名批次或重寫已完成項目|

## 重跑

在乾淨樹執行 `python tests/landmark-studio/skill.py`。測試不使用前一輪工作紀錄，為 D 產生一次性隨機批次。每個步驟另開 Python 程序，核對空結果、不合法座標和路徑、重複完成、批次檔唯讀續跑、整批結束。另查名稱、臺南市中西區、座標、類別、研究、精修、驗收、自動下一批和新候選。這是格式及流程驗證。實際 WebGL 畫面與地理交叉測試分別見 VISUAL-REVIEW.md 及 geo-report.json。
