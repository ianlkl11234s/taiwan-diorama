#!/usr/bin/env python3
"""第二輪（OSM 道路）前後對照：左＝加道路前、右＝加道路後，同一個近景角度。

python3 scripts/04_before_after.py <before.png> <after.png> <輸出.png>
"""
import sys

from PIL import Image, ImageDraw, ImageFont

FONT = "/System/Library/Fonts/STHeiti Medium.ttc"
before, after, out = sys.argv[1:4]
ims = [Image.open(p).convert("RGB") for p in (before, after)]
W, H = ims[0].size
sheet = Image.new("RGB", (W * 2 + 24, H + 16), (24, 24, 24))
for i, (im, label) in enumerate(zip(ims, ["之前：沒有道路", "之後：OSM 道路＋綠地＋鋪面"])):
    d = ImageDraw.Draw(im, "RGBA")
    f = ImageFont.truetype(FONT, 48)
    x0, y0, x1, y1 = d.textbbox((28, 22), label, font=f)
    d.rounded_rectangle((x0 - 14, y0 - 10, x1 + 14, y1 + 12), 12, fill=(0, 0, 0, 130))
    d.text((28, 22), label, font=f, fill=(255, 255, 255))
    sheet.paste(im, (8 + i * (W + 8), 8))
sheet.save(out, optimize=True)
print(out, sheet.size)
