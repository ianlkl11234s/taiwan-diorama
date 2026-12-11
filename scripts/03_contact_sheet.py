#!/usr/bin/env python3
"""把 renders/preview/ 的 8 張（四種風格 × 日／夜）拼成 2 欄 × 4 列對照圖，每格左上大字標風格名＋日／夜。

python3 scripts/03_contact_sheet.py [預覽資料夾]
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE.parent / "renders/preview"
FONT = "/System/Library/Fonts/STHeiti Medium.ttc"  # 與 shared/lib/poster.py 相同字型
STYLES = [("fog", "霧玻璃箱"), ("moss", "苔蘚"), ("resin", "樹脂沙層"), ("model", "桌上建築模型")]
DN = [("day", "白天"), ("night", "晚上")]
CELL_W = 1050  # 每格寬（原圖 1400×900 等比縮）

cells = []
for sid, sname in STYLES:
    for did, dname in DN:
        im = Image.open(SRC / f"{sid}_{did}.png").convert("RGB")
        h = round(im.height * CELL_W / im.width)
        im = im.resize((CELL_W, h), Image.LANCZOS)
        d = ImageDraw.Draw(im, "RGBA")
        f = ImageFont.truetype(FONT, 54)
        label = f"{sname}／{dname}"  # STHeiti 沒有「・」字形
        x0, y0, x1, y1 = d.textbbox((28, 22), label, font=f)
        d.rounded_rectangle((x0 - 14, y0 - 10, x1 + 14, y1 + 12), 12, fill=(0, 0, 0, 120))
        d.text((28, 22), label, font=f, fill=(255, 255, 255))
        cells.append(im)

gap = 8
W = CELL_W * 2 + gap * 3
H = cells[0].height * 4 + gap * 5
sheet = Image.new("RGB", (W, H), (24, 24, 24))
for i, im in enumerate(cells):
    r, c = divmod(i, 2)
    sheet.paste(im, (gap + c * (CELL_W + gap), gap + r * (im.height + gap)))
out = SRC / "compare_styles_daynight.png"
sheet.save(out, optimize=True)
print(out, sheet.size)
