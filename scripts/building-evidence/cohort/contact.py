"""Show full pairs with a magnified crop of each top-view change."""
import argparse
import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageChops
from capture import ROOT, WORK


def sheet(rows,path,w=132):
    h=w*3//4
    out=Image.new('RGB',(8*w+106,len(rows)*(h+4)+20),'#163432')
    d=ImageDraw.Draw(out)
    for i,text in enumerate(['82 deg','detail / crop','45 deg','32 deg']):
        d.text((92+i*(w*2+4),3),text+'     BEFORE / AFTER',fill='white')
    for row,(key,index,views) in enumerate(rows):
        y=20+row*(h+4)
        d.text((3,y+5),f'{key}-{index}',fill='white')
        for j,v in enumerate(('top','angle','far')):
            d.text((3,y+24+j*14),v+' '+str(views[v]['changed']),fill='#ccdcd4')
        for i,label in enumerate(('top','detail','angle','far')):
            crop=label not in views
            if crop:
                label='top'
            pair=[Image.open(ROOT/key/f'{index}-{label}-{m}.png').convert('RGB') for m in ('before','after')]
            if crop:
                diff=ImageChops.difference(*pair).convert('L')
                box=diff.point(lambda p:255 if p>8 else 0).getbbox() or views[label]['bounds']
                if box:
                    a,b,c,e=box
                    x0=max(0,min((a+c)//2-64,256))
                    y0=max(0,min((b+e)//2-48,192))
                    pair=[im.crop((x0,y0,x0+128,y0+96)) for im in pair]
            for k,im in enumerate(pair):
                out.paste(im.resize((w,h),Image.Resampling.LANCZOS),(90+i*(w*2+4)+k*w,y))
    out.save(path,quality=95)


def collected():
    for path in sorted(ROOT.glob('f*/checkpoint.json')):
        cp=json.loads(path.read_text())
        for idx,views in cp['shots'].items():
            yield path.parent.name,idx,views


if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--rows',type=int,default=15)
    p.add_argument('--width',type=int,default=132)
    p.add_argument('--keys',nargs='+')
    p.add_argument('--finish',action='store_true')
    args=p.parse_args()
    if args.finish:
        ROOT=WORK/'finish'
    rows=[r for r in collected() if not args.keys or '-'.join(r[:2]) in args.keys]
    print(len(rows))
    for i in range(0,len(rows),args.rows):
        sheet(rows[i:i+args.rows],ROOT/f'sheet-{i//args.rows:02}.jpg',args.width)
