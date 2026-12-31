"""Package only manually selected slope comparisons. No web deployment."""
import json
from pathlib import Path
import shutil
from PIL import Image
from exhibit import DEST, CASES, REVIEWS, digest, read


def collect(keys):
    doc=Path('docs/building-evidence')
    roads=list(map(json.loads,(doc/'road-review.jsonl').read_text().splitlines()))
    output={}
    for key in keys:
        source=REVIEWS[key]
        info=read(DEST/(key+'.json'))
        checked=[r for r in roads if r['frame']==key]
        if (info['tag']!=source['tag'] or list(info['shots'])!=CASES[key] or
            sorted(r['id'] for r in checked)!=sorted(w['id'] for w in source['walls']) or
            any(r['match']!='clear' or r['frameTag']!=source['tag'] for r in checked)):
            raise ValueError('Unverified scene '+key)
        bid=int(CASES[key][-1].removeprefix('wall-'))
        w,=[w for w in source['walls'] if w['bid']==bid]
        gap=w['base']-w['before'][2]
        if gap<=0 or w['bottom']>=w['after'][2]:
            raise ValueError('Unverified gap')
        for i,(label,shot) in enumerate(info['shots'].items()):
            if not shot['bounds'] or shot['camera']!=source['captures'][label]['camera']:
                raise ValueError('Camera or pixel check failed '+key)
            for mode,img in zip(('before','after'),shot['images'],strict=True):
                path=DEST/f'{key}-{i}-{mode}.webp'
                if digest(path)!=img['sha256'] or Image.open(path).size!=(960,720):
                    raise ValueError(path)
        output[key]=dict(**info,id=w['id'],bid=bid,gapCm=round(100*gap,1))
    return output


if __name__=='__main__':
    items=collect(['f124','f158'])
    gallery=Path('public/building-review')
    for key in items:
        for i in range(3):
            for side in ['before','after']:
                path=DEST/f'{key}-{i}-{side}.webp'
                shutil.copyfile(path,gallery/path.name)
        with Image.open(gallery/f'{key}-0-after.webp') as im:
            im.resize((240,180),Image.Resampling.LANCZOS).save(gallery/'thumbs'/f'{key}.webp',quality=82)
    Path('docs/building-evidence/hills-exhibit.json').write_text(json.dumps(items,indent=2)+'\n')
