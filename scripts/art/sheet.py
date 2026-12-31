"""Generate inspection sheets from unmodified viewer captures."""
from pathlib import Path
import sys
from PIL import Image, ImageDraw
root=Path('work/art-direction')
sites='xinyi jiufen tainan chishang harbor lanyu'.split()
stage=sys.argv[1]
ids=sys.argv[2:] or sites
(root/'comparisons').mkdir(exist_ok=True)
for name in ids:
    board=Image.new('RGB',(6*266,3*153+22),'#eae7de')
    draw=ImageDraw.Draw(board)
    for j,title in enumerate(['Dawn','Sunrise','Transit','Gold','Blue','Night']):
        draw.text((j*266+5,4),title,fill='#232525')
        for i in range(3):
            path=root/stage/f'{name}-{i}-{j}.jpg'
            if path.exists():
                img=Image.open(path)
                img.thumbnail((264,151))
                board.paste(img,(j*266,23+i*153))
    board.save(root/'comparisons'/f'{stage}-{name}.jpg',quality=94)
