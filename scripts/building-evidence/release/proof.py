"""Verify local render pairs and write contact sheets for manual inspection."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys

from PIL import Image, ImageDraw

work=Path('work/evidence')
def sheets(root,rows):
    for j in range(0,len(rows),12):
        part=rows[j:j+12]
        page=Image.new('RGB',(1140,166*((len(part)+2)//3)),'#efede9')
        for i,(name,a,b) in enumerate(part):
            x,y=i%3*380,i//3*166
            ImageDraw.Draw(page).text((x+4,y+3),name,fill='black')
            for k,img in enumerate([a,b]):
                with Image.open(img) as im:
                    page.paste(im.resize((188,141),Image.Resampling.LANCZOS),(x+188*k,y+19))
        page.save(root/f'pairs-{j//12}.jpg',quality=94)


def inspect(rev):
    root=work/'integration'/rev/'work/evidence/scene'
    rows=[]
    for path in sorted(root.glob('f*/checkpoint.json')):
        cp=json.loads(path.read_text())
        for file,digest in cp['images'].items():
            if hashlib.sha256((path.parent/file).read_bytes()).hexdigest()!=digest:
                raise ValueError(file)
        for label,shot in cp['shots'].items():
            rows.append((f"{path.parent.name} {label} {shot['changed']}",*[
                path.parent/f'{label}-{mode}.png' for mode in ('before','after')]))
    if not rows:
        raise ValueError('No captures')
    sheets(root,rows)


if __name__=='__main__':
    inspect(subprocess.check_output(['git','rev-parse','--verify',sys.argv[1]+'^{commit}'],text=True).strip())
