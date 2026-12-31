"""Assess fixed-camera display luminance on the original JPEGs. No retouching."""
from pathlib import Path
import json
import numpy as np
from PIL import Image

path = Path('work/evening')

def gray(name, stage='after'):
    with Image.open(path / stage / (name + '.jpg')) as im:
        assert im.size == (1152, 648)
        return np.array(im.convert('L'), dtype=float)

def mean(image):
    return round(float(image.mean()), 3)

stats = {}
for scene in ['dusk', 'evening', 'closing', 'last', 'midnight', 'late']:
    image = gray(scene)
    stats[scene] = dict(frame=mean(image), tower=mean(image[115:367,590:620]))
for field in ['frame','tower']:
    values = [item[field] for item in stats.values()]
    assert values == sorted(values,reverse=True)
for site in ['town','jiufen','chishang','harbor','lanyu']:
    lit, late = [mean(gray(site + '-' + tag)) for tag in ('lit', 'late')]
    assert lit > late
    stats[site] = dict(lit=lit, late=late)
for name in ['evening','late','noon']:
    stats['old-'+name] = mean(gray(name, 'before'))
stats['delta-noon'] = mean(abs(gray('noon','before') - gray('noon')))
stats['delta-midnight'] = mean(abs(gray('last') - gray('midnight')))
assert stats['delta-noon'] < 2 and stats['delta-midnight'] < 2
assert stats['evening']['frame'] > stats['old-evening'] > stats['old-late'] > stats['late']['frame']
report = json.dumps(stats, indent=2)
(path / 'night-report.json').write_text(report + '\n')
print(report)
