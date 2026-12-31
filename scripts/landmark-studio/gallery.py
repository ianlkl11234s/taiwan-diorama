"""Export two small product thumbnails per reviewed site. Keep QA captures under work/."""
import json,sys
from pathlib import Path
from PIL import Image

root=Path('public/landmarks')
shots=Path('work/landmark-studio')
db={r['id']:r for r in json.loads(Path('docs/landmark-studio/catalog.json').read_text())}
types='城市建築 高樓 古蹟 廟宇 近代建築 表演藝術 博物館 車站 教堂 燈塔 橋梁 工業遺產 離島聚落 原住民族建築 公共設施'.split()
rows=[]
for key in sys.argv[1:] or [k for k in db if db[k]['visual']=='pass']:
    row=db[key]
    for view,suffix in [(row.get('cover','A'),''),('E','-area')]:
        with Image.open(shots/f'{key}-after-{view}.png') as im:
            im.thumbnail((480,360))
            im.save(root/f'{key}{suffix}.webp',quality=84)
    rows.append({k:row[k] for k in ('id','county','district','name','lon','lat','feature')} |
                {'kind':types[ord(row['type'])-65]})
assert rows
(root/'index.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2)+'\n')
