"""Regenerate CSV, progress, coverage and the work queue from catalog.json."""
import csv,json
from collections import Counter
from pathlib import Path
from string import ascii_uppercase
base=Path('docs/landmark-studio')
db=json.loads((base/'catalog.json').read_text())
types=dict(zip(ascii_uppercase,'城市建築 高樓與天際線 歷史古蹟 傳統廟宇 日治時期建築 現代文化建築 博物館美術館 特色車站 教堂 燈塔 特色橋梁 工業遺產 離島聚落 原住民族特色建築 公共設施'.split()))
counties='基隆市 臺北市 新北市 桃園市 新竹市 新竹縣 苗栗縣 臺中市 彰化縣 南投縣 雲林縣 嘉義市 嘉義縣 臺南市 高雄市 屏東縣 宜蘭縣 花蓮縣 臺東縣 澎湖縣 金門縣 連江縣'.split()
assert len(db)==len({r['id'] for r in db})==len({(r['county'],r['district'],r['name']) for r in db})
assert set(counties)=={r['county'] for r in db}
assert set(types)=={r['type'] for r in db}
assert all(r['source'] and r['district'] and 118<r['lon']<123 and 21<r['lat']<27 for r in db)
assert all(r['status'] in 'candidate researched modeling modeled integrated-preview visual-review verified blocked needs-refinement'.split() for r in db)
models=[r for r in db if r['modelVersion']]
todo=sorted((r for r in db if not r['modelVersion'] and not r['existing'] and r['status'] in ('candidate','researched')),key=lambda r:(-r['priority'],r['id']))
assert len(todo)>=150 and min(Counter(r['county'] for r in todo).values())>=3
assert all(sum(r['county']==county for r in todo)>=3 for county in counties)
assert len(set(r['county'] for r in models))>=10 and len(set(r['type'] for r in models))>=6

with (base/'catalog.csv').open('w',encoding='utf-8-sig',newline='') as file:
    writer=csv.DictWriter(file,fieldnames=list(dict.fromkeys(k for r in db for k in r)),lineterminator='\n')
    writer.writeheader()
    for r in db:
        writer.writerow({k:json.dumps(v,ensure_ascii=False) if isinstance(v,(dict,list)) else v for k,v in r.items()})

def write(name,lines):
    (base/name).write_text('\n'.join(lines)+'\n')
def summary(key,v):
    rows=[r for r in db if r[key]==v]
    return '|'.join(map(str,[len(rows),sum(r in todo for r in rows),sum(r in models and not r['existing'] for r in rows),sum(r in models and bool(r['existing']) for r in rows)]))
def unit(key,pairs):
    return ['|地區或類型|總筆數|候選|新作|精修|','|---|---:|---:|---:|---:|']+[f'|{label}|{summary(key,v)}|' for v,label in pairs]
write('coverage.md',[
    '# 全臺候選分布','',
    f'共 {len(db)} 筆，其中 {len(todo)} 筆仍待建模。首批 {len(models)} 件，涵蓋 {len(set(r["county"] for r in models))} 縣市與 {len(set(r["type"] for r in models))} 類。既有其他模型另見 [盤點](INVENTORY.md)，不灌入候選數。','',
    *unit('county',zip(counties,counties)),'',*unit('type',[(k,k+' '+v) for k,v in types.items()]),'',
    '## 資料口徑','',
    '- 主檔為 catalog.json，執行 python scripts/landmark-studio/export.py 更新 CSV 及三份清單。時間用 UTC。經緯度為 WGS84。資料點只代表查找位置，正式建模要另核對主體建築。候選按名稱、地區與地點類型逐筆篩選，排除沒有來源座標及異地同名者，未逐一查核開放、整修或遷址現況。',
    '- 地名來自 v1 內政部地名資訊，POI 來自 v2 綜合圖磚。corroboration 記同名且約 167 m 內的另一份點位或專案海岸圖層，兩資料可能同源。POI 行政區由位置及地方資料判讀，邊界待複查。feature 為建模考察重點。中信心指多份點位或已核對輪廓，低信心指單一位置線索。均不代表立面尺寸已實測。',
    '- image 為內政部國土測繪中心 PHOTO2 的中心圖磚索引。僅首批 research 記錄實際查閱的鳥瞰角度。其餘供後續定位，未抓取作模型貼圖。v7Box 是主輪廓最小旋轉矩形兩邊公尺長、軸角度與來源屬性，可能含估高或樹冠。estimate 是模型名義寬、深、高，fit 是局部退縮。軸角不等於正面。未確認的物理值為 null，CSV 對應空欄。',
    '- 取用條件依 [資料清單](../../data/SOURCE.md)。© OpenStreetMap contributors（ODbL）、政府資料開放授權條款第 1 版、Overture Maps（ODbL／CC BY 4.0）、GlobalBuildingAtlas（CC BY-NC 4.0）。依專案限制僅供非商用，照片權利另計，不在庫中散布。',
    '- 以 [政府開放資料目錄](https://data.gov.tw/api/v2/rest/dataset/export?format=csv) 核對標題與摘要。governmentRecord 是已讀的公開目錄資訊，followUpDatasets 是待查清單，尚未取得明細。專案海岸點位來自 web/gen/coastal-sites.json。該檔標記的 [6091](https://data.gov.tw/dataset/6091) 實為教育部大專校院名錄，已從地標證據移除。另見 [來源覆核](SOURCES.md)。',
    '- 難度、辨識、視覺影響為 1 至 5 級主觀評估。起始分為辨識 × 7 加影響 × 6，另計可重用構件、在地性、離島與文化代表性、交叉資料。再由人工按輪廓、已查參考與跨組風險調整。優先度高者先做研究，交通、水面、校園與聚落須先釐清範圍。'])
write('BACKLOG.md',['# 下一批地標','',f'共 {len(todo)} 筆。逐一核對現況與授權後才動工。同一聚落與單棟廟宇不重複計算。','',
    '|ID|地區|名稱|類型|分數|考察重點|','|---|---|---|---|---:|---|']+
    [f"|{r['id']}|{r['county']}{r['district']}|{r['name']}|{r['type']}|{r['priority']}|{r['feature']}|" for r in todo])
write('STATUS.md',['# 地標工作進度','',
    f"本輪專屬模型 {len(models)} 件，新作 {sum(not r['existing'] for r in models)}，精修 {sum(bool(r['existing']) for r in models)}。隔離預覽 {sum(r['preview'] for r in models)}，視覺通過 {sum(r['visual']=='pass' for r in models)}，正式 3D 整合 {sum(r['integrated'] for r in models)}，正式 3D 部署 {sum(r['deployed'] for r in models)}。靜態圖鑑發布狀態獨立追蹤。",
    '','|ID|名稱|縣市|版次|狀態|畫面|日期（UTC）|','|---|---|---|---|---|---|---|']+
    [f"|{r['id']}|{r['name']}|{r['county']}|{r['modelVersion']}|{r['status']}|{r['visual']}|{r['updated']}|" for r in models])
print(len(db),len(todo),len(models))
