"""Export three small product thumbnails per reviewed site. Keep QA captures under work/."""
import json
from pathlib import Path
from PIL import Image

root=Path('public/landmarks')
shots=Path('work/landmark-studio')
db={r['id']:r for r in json.loads(Path('docs/landmark-studio/catalog.json').read_text())}
types='城市建築 高樓 古蹟 廟宇 近代建築 表演藝術 博物館 車站 教堂 燈塔 橋梁 工業遺產 離島聚落 原住民族建築 公共設施'.split()
rows=[]
selected=[k for k in db if db[k]['visual']=='pass']
for key in sorted(selected,key=lambda k:db[k].get('order',100)):
    row=db[key]
    for view,suffix in [('after-A',''),('after-E','-area'),('before-A','-before')]:
        with Image.open(shots/f'{key}-{view}.png') as im:
            im.thumbnail((480,360))
            im.save(root/f'{key}{suffix}.webp',quality=84)
    rows.append({k:row[k] for k in ('id','county','district','lon','lat','feature','english')} |
                {'name':row['name'].replace('ˍ','・'),'detail':row['research']['layers'],'kind':types[ord(row['type'])-65]})
assert rows
(root/'index.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2)+'\n')
