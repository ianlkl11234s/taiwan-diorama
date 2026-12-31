"""Prepare local website assets only from explicitly reviewed WebGL pairs."""
import hashlib
import json
from pathlib import Path
import shutil
import sys
from PIL import Image

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[3]
GALLERY=ROOT/'public/building-review'
WORK=ROOT/'work/evidence/live/review'
DOC=ROOT/'docs/building-evidence'
LABELS=('block','roof','edge')


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def collect(notes):
    data={}
    approved={r[0]:[t[0] for t in r[4]] for r in json.loads((HERE.parent/'approved.json').read_text())}
    sites=json.loads((HERE/'sites.json').read_text())
    for key,city,name,host in sites:
        record=json.loads((WORK/key/'checkpoint.json').read_text())
        if sorted(r['id'] for r in record['rows'])!=sorted(approved[key]) or record['rows'][record['chosen']]['id']!=host:
            raise ValueError('Unexpected roofs '+key)
        if len(notes[key])!=3 or any(not note.strip() for note in notes[key]):
            raise ValueError('Missing review '+key)
        record.update(city=city,name=name,notes=notes[key])
        for label in LABELS:
            shot=record['shots'][label]
            a,b=shot['images']
            if a['camera']!=b['camera'] or a['enabled'] or not b['enabled'] or not shot['bounds']:
                raise ValueError('Check view '+key+' '+label)
            for mode,row in zip(('before','after'),(a,b)):
                f=WORK/key/f'{label}-{mode}.webp'
                if sha(f)!=row['sha256'] or Image.open(f).size!=(960,720):
                    raise ValueError(f)
        data[key]=record
    if len({r['tag'] for r in data.values()})!=1:
        raise ValueError('Mixed capture versions')
    return data


def package(data):
    cases=[]
    roofs=GALLERY/'roofs'
    roofs.mkdir(exist_ok=True)
    thumbs=GALLERY/'thumbs'
    thumbs.mkdir(exist_ok=True)
    for key,item in data.items():
        area=item['rows'][item['chosen']]['removed']
        cases.append(dict(id=key,city=item['city'],name=item['name'],value=f'{area:.2f}',notes=item['notes'],
                          unit='m²',fact='這棟程序化增建減少的平面面積',middle='屋頂',last='邊緣',roof=True))
        for i,label in enumerate(LABELS):
            for state in ['before','after']:
                shutil.copyfile(WORK/key/f'{label}-{state}.webp',roofs/f'{key}-{i}-{state}.webp')
    for directory in [roofs,GALLERY]:
        for path in directory.glob('f???-0-after.webp'):
            with Image.open(path) as im:
                im.resize((240,180),Image.Resampling.LANCZOS).save(thumbs/(path.name[:4]+'.webp'),quality=82)
    (roofs/'cases.js').write_text('const roofCases='+json.dumps(cases,ensure_ascii=False,indent=2)+';\n')
    (DOC/'live-roofs.json').write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')


if __name__=='__main__':
    if len(sys.argv)!=2:
        raise SystemExit('Expected the path of an ordered JSON object of visual notes')
    package(collect(json.loads(Path(sys.argv[1]).read_text())))
