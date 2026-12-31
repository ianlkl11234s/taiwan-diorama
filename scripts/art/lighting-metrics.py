"""Check matched cameras, clock and daytime equivalence. Values are image gray levels."""
import csv
import json
import os
from pathlib import Path
import numpy as np
from PIL import Image

root = Path(os.environ.get('OUT','work/lights/review'))
records = []
for site in ('chishang','jiufen','tainan','xinyi'):
    rows = json.loads((root/(site+'.json')).read_text())['rows']
    for first,second in zip(rows[::2],rows[1::2],strict=True):
        assert first['cam']==second['cam'] and first['solar']==second['solar']
        assert first['name']==second['name']
        a,b = [np.array(Image.open(root/v['file']).convert('L'),dtype=float) for v in (first,second)]
        diff = abs(a-b).mean()
        assert (diff==0)==(first['name']=='day')
        records.append((first['file'],round(a.mean(),2),round(b.mean(),2),round(diff,3),
                        int((a>245).sum()),int((b>245).sum())))
with (root/'results.csv').open('w',newline='') as f:
    writer=csv.writer(f)
    writer.writerow(['frame','before_mean','after_mean','mean_abs_difference','before_above_245','after_above_245'])
    writer.writerows(records)
print(f'Checked {len(records)} before/after pairs.')
