#!/usr/bin/env python3
"""把結果疊在正射影像上核對：sheet.py ncku 輸出.jpg [西,南,東,北] [trees]。圖只留本機。"""
import sys
import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import Point
from frame import Frame
import json
from frame import ROOT

name, dst = sys.argv[1:3]
fr = Frame(name)
doc = json.loads((ROOT / 'web/campuses' / f'{name}.json').read_text())
im = Image.fromarray(fr.photo().astype(np.uint8))
w, s, e, n = map(float, sys.argv[3].split(',')) if len(sys.argv) > 3 and ',' in sys.argv[3] else fr.site['bbox']
a, b = fr.px(*fr.xy(w, n)), fr.px(*fr.xy(e, s))
im = im.crop((*map(int, a), *map(int, b)))
k = min(6, 1600 / max(im.size))
im = im.resize((int(im.width * k), int(im.height * k)), Image.LANCZOS)
d = ImageDraw.Draw(im)
at = lambda x, y: tuple((v - o) * k for v, o in zip(fr.px(x, y), (int(a[0]), int(a[1]))))
gone = [Point(*p) for p in doc['remove']]
for g in fr.buildings():
    if g['src'] not in doc['guess'] and g['g'].geom_type == 'Polygon' and not any(g['g'].distance(p) < .5 for p in gone):
        d.line([at(*c) for c in g['g'].exterior.coords], fill='cyan', width=2)
for f, known, roof, r in doc['houses']:
    q = [at(r[i] / 10, r[i + 1] / 10) for i in range(0, len(r), 2)]
    d.line(q + q[:1], fill='#ffd400' if known else '#ff4040', width=2)
    d.text((sum(x for x, _ in q) / len(q) - 3, sum(y for _, y in q) / len(q) - 5), str(f), fill='white', stroke_width=1, stroke_fill='black')
if 'trees' in sys.argv:
    t = doc['trees']
    for i in range(0, len(t), 3):
        x, y = at(t[i] / 10, t[i + 1] / 10)
        r = (t[i + 2] / 10 * .34 + 1.15) * .92 * 2 * k
        d.ellipse((x - r, y - r, x + r, y + r), outline='#40ff40')
im.save(dst, quality=88)
print(im.size)
