# 研究
先查 docs/landmark-studio/catalog.json 的 id、別名與 150 m 內的項目。另查 web/places/labels.json、index.js、catalog.js、landmarks.js 最後的 Object.assign、web/landmarks.json 和 web/gen/coastal-sites.json。學校、山城與道路附屬設施也可能有同址模型。以建築為單位，校區不等於每棟校舍都有模型。

讀 data/SOURCE.md 與 docs/PLAN-coverage.md。核對官方說明、正面、兩側、背面、鳥瞰、屋頂、完工／拆改狀態。references 只記已看過的材料，新線索另列。填研究表的量體、層次、開口、附屬建物、辨識特徵、取捨與不確定性。尺寸分來源值、量圖值和設計估算。只有影像或名稱線索時先標低信心。來源不足換下一件。

查看 docs/landmark-studio/SOURCES.md。官方資料集編號也要逐筆核對標題及機關。governmentRecord 只記實際讀過的目錄證據，followUpDatasets 只作研究線索。依文件下載目錄後執行 python scripts/landmark-studio/verify-directory.py work/landmark-studio/directory.csv。確認單筆內容、測量方法和權利後才能把尺寸寫入 verifiedDimensions。以塔體高度、燈火海拔、地面相對海拔為例，三者分開記錄。
