"""Check the #51 browser evidence after run.py, projection.py and capture.py."""
import json
import math
import sys
from pathlib import Path

from PIL import Image

base = Path(sys.argv[1]) if len(sys.argv)>1 else Path('work/landmark-studio')
images = base/'viewer51'
docs = Path('docs/landmark-studio')
def read(path):
    return json.loads(path.read_text())

rules = read(docs/'viewer-allowlist.json')
metrics = read(docs/'generation.json')
snapshot = read(base/'activation.json')
checks = read(base/'shell.json')
assert set(metrics)==set(snapshot['models'])==set(checks)
assert len(snapshot['protected'])==7
# All transport and infrastructure counters must remain stable. The viewer
# re-seeds illustrative roofs by array position. Record the other known changes
# individually, so changes elsewhere (including extra skipped details) fail.
details = {
    'shihsan': {'district.fronts': (58, 57)},
    'chiayi': {'poi': (7, 6), 'skipped': (28, 29)},
    'hayashi': {'street.scooters': (459, 452)},
}

def counters(row, prefix=''):
    for name, value in row.items():
        label = prefix + name
        if isinstance(value, dict):
            yield from counters(value, label + '.')
        else:
            yield label, value

assert rules.keys() <= snapshot['models'].keys()
counts = {'before':0,'after':0,'themes':0}
for key,record in snapshot['models'].items():
    active = record['preview']
    assert active['protectedGrade'] and active['named']==record['original']['named'],key
    frames = read(images/f'{key}-after.json')
    themes = ['white', 'jade'] if key in ('ntm', 'makung', 'taichung') else []
    for angle in [*'ABCDE', *themes]:
        frame = frames[angle]
        assert frame['transit'] and frame['timing'],key
        assert sorted(frame['places']['active'])==sorted(active['groups']),key
        assert math.isfinite(frame['places']['heights'][key]),key
        assert all(frame[k]==metrics[key]['after'][k] for k in ('meshes','triangles')),key
        with Image.open(images/f'{key}-after-{angle}.png') as image:
            assert image.size==(480,360)
            image.verify()
        if angle in themes:
            assert frame['shot']==frames['B']['shot'],key
            counts['themes']+=1
        else:
            counts['after']+=1
    assert len({json.dumps(frames[v]['shot'],sort_keys=True) for v in 'ABCDE'})==5,key
    if key not in rules:
        continue
    assert active['exact'] and active['groups']==[key] and not record['original']['groups'],key
    assert checks[key]['ids']==[rules[key]['id']] and checks[key]['overlap']>=99,key
    assert not any(checks[key][s] for s in ['neighbours','roads','water','elevated']),key
    original=read(images/f'{key}-before.json')['A']
    assert original['shot']==frames['A']['shot'] and original['transit'],key
    assert not original.get('places') and not original['meshes'],key
    assert original['buildings']==frames['A']['buildings']+1,key
    with Image.open(images/f'{key}-before-A.png') as image:
        assert image.size==(480,360)
        image.verify()
    before = dict(counters(original['transit']))
    after = dict(counters(frames['A']['transit']))
    assert before.keys()==after.keys(),key
    changes = {k:(v,after[k]) for k,v in before.items() if v!=after[k]}
    known = {'roofs.roofs','roofs.panels','roofs.units'}
    assert {k:v for k,v in changes.items() if k not in known}==details.get(key,{}),(key,changes)
    counts['before']+=1
    print(key,original['buildings'],'->',frames['A']['buildings'],changes)
assert counts=={'before':len(rules),'after':5*len(metrics),'themes':6}
print('PASS',counts)
