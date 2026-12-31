# 政府目錄覆核

2026-12-31 UTC 取得政府資料開放平臺的 [詮釋資料 CSV](https://data.gov.tw/api/v2/rest/dataset/export?format=csv)，核對標題、摘要、欄位、提供機關及授權。此檔僅供本機核對，無須入庫。地名、POI 與模型依據另見 [資料口徑](coverage.md) 和各筆 research。

## 海岸圖層的編號疑義

專案 web/gen/coastal-sites.json 與 scripts/build_coastal.py 都寫 6091。逐一查對目錄及 [6091 單頁](https://data.gov.tw/dataset/6091)，該編號屬教育部大專校院名錄。已移除三座塔的錯誤來源網址。保留專案海岸點作圖層匹配，沒有改動海岸檔案。下列目錄也不能證明上游當初用了哪個檔案，需由資料維護者核對原快照。

|塔名|目錄能確認的內容|仍待取得|
|---|---|---|
|觀音白沙岬燈塔|[航港局 174419](https://data.gov.tw/dataset/174419) 的標題為桃園市市定古蹟，摘要記錄 2017 年委託修復再利用計畫。|規劃圖、入口朝向及塔徑。|
|鵝鑾鼻燈塔|[航港局 174425](https://data.gov.tw/dataset/174425) 標為屏東縣歷史建築，摘要記錄 2019 年第一期工程開工。|修復後的塔身與燈室剖面。|
|綠島燈塔|[航港局 174427](https://data.gov.tw/dataset/174427) 標為臺東縣歷史建築，摘要記錄第一期修復工程。|下一批先核塔心與附屬房舍。|
|三貂角燈塔|本輪只以地名、正射及專案海岸點定位，未在上述單塔修復摘要找到依據。|入口及塔高優先補查。|

三筆修復摘要的授權為政府資料開放授權條款第 1 版。年份只描述工程，不填入建造年代。待取用的目錄包含 [28142 燈塔燈質表](https://data.gov.tw/dataset/28142) 和 [38866 台灣燈塔](https://data.gov.tw/dataset/38866)。核對塔體高度和燈火海拔時要分欄。

## 其餘來源與重跑

部分機關下載端點在 Cloud 回傳 403，包括燈塔資料、臺鐵及林鐵資料、部分地方古蹟和文資資料。未繞行限制。各模型的 followUpDatasets 僅列可進一步查找的資料集，未比對的單筆資料不列為地標證據。古蹟公告日、站點啟用日與目前站房完工日須分別看待。

```sh
mkdir -p work/landmark-studio
curl -fsSL 'https://data.gov.tw/api/v2/rest/dataset/export?format=csv' -o work/landmark-studio/directory.csv
python scripts/landmark-studio/verify-directory.py work/landmark-studio/directory.csv
```
