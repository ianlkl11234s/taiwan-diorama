"""Local plan views for manual triage. Not photographs or WebGL screenshots."""
from pathlib import Path
import json
from PIL import Image, ImageDraw, ImageFont

WORK=Path('work/evidence')
DEST=WORK/'road-sheets'
INK='#153a32'
PAGE='#f2efe6'
PAPER='#fffcf5'
SIZE=132
GRID=4
PER_PAGE=20
FONT=ImageFont.load_default(size=13)
SMALL=ImageFont.load_default(size=11)


def diagram(item,project):
    im=Image.new('RGB',(SIZE,SIZE),PAPER)
    d=ImageDraw.Draw(im)
    if not item:
        d.text((20,50),'No match',fill=INK,font=FONT)
        return im
    for i,ring in enumerate(item['rings']):
        d.polygon([project(p) for p in ring],fill='#aaccbf' if i==0 else PAPER,outline=INK)
    for line in item['lines']:
        pts=[project(p) for p in line]
        d.line(pts,fill='#b33e18',width=2)
        for x,y in (pts[0],pts[-1]):
            d.ellipse((x-3,y-3,x+3,y+3),fill='#742507')
    return im


def panel(row):
    pts=[p for item in (row.get('tile'),row['pack']) if item for p in item['rings'][0]]
    if not pts:
        raise ValueError('No geometry')
    x,y=zip(*pts)
    m=max(max(x)-min(x),max(y)-min(y),1)
    scale=(SIZE-26)/m
    cx,cy=(min(x)+max(x))/2,(min(y)+max(y))/2
    project=lambda p:(round(SIZE/2+(p[0]-cx)*scale),round(SIZE/2-(p[1]-cy)*scale))
    im=Image.new('RGB',(284,182),PAGE)
    d=ImageDraw.Draw(im)
    d.text((6,1),f"{row['key']} / {row['bid']}    {row['id']}",font=FONT,fill=INK)
    for j,(field,label) in enumerate((('tile','raw'),('pack','model'))):
        u=6+j*(SIZE+4)
        im.paste(diagram(row.get(field),project),(u,22))
        d.text((u,156),row[label],font=FONT,fill=INK)
    d.text((225,156),f'{m:.1f} m',font=SMALL,fill=INK)
    return im


def main():
    items=json.loads((WORK/'road-sketches.json').read_text())
    DEST.mkdir(parents=True,exist_ok=True)
    for n in range(0,len(items),PER_PAGE):
        rows=items[n:n+PER_PAGE]
        out=Image.new('RGB',(GRID*284,42+182*((len(rows)+GRID-1)//GRID)),PAGE)
        d=ImageDraw.Draw(out)
        d.text((6,0),f"{n+1}-{n+len(rows)} / {len(items)}    v7 + OSM (left)   |   generated pack (right)     Red: intersecting centrelines only. Dots: line ends. Size: longer box side.",font=FONT,fill=INK)
        d.text((6,20),'North up. Scale shared within each pair only. 2D review only.  © OpenStreetMap contributors, project buildings v7. Non-commercial, local review.',font=SMALL,fill=INK)
        for j,row in enumerate(rows):
            out.paste(panel(row),((j%GRID)*284,42+(j//GRID)*182))
        out.save(DEST/f'{n//PER_PAGE+1:02}.png')
    print(len(items),'diagnostics')


if __name__=='__main__':
    main()
