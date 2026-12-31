"""Compose full-scene comparison pairs with an optional 1:1 detail."""
import argparse
from PIL import Image, ImageDraw, ImageChops
from render import ROOT, read


def pairs(folder,label):
    return [Image.open(folder/f'{label}-{m}.png').convert('RGB') for m in ('before','after')]


def detail(pair):
    diff=ImageChops.difference(*pair).convert('L')
    box=diff.point(lambda p:255 if p>12 else 0).getbbox() or diff.getbbox()
    if box is None:
        return pair
    a,b,c,d=box
    x=max(0,min((a+c)//2-68,264))
    y=max(0,min((b+d)//2-51,198))
    return [im.crop((x,y,x+136,y+102)) for im in pair]


def sheet(rows,labels,path,w):
    h=w*3//4
    out=Image.new('RGB',(88+(2*w+6)*len(labels),len(rows)*(h+4)+20),'#163432')
    pen=ImageDraw.Draw(out)
    for i,text in enumerate(labels):
        pen.text((88+i*(w*2+6),3),text+'   BEFORE / AFTER',fill='white')
    for row,(key,name,shots) in enumerate(rows):
        y=20+row*(h+4)
        pen.text((3,y+5),key+' '+name,fill='white')
        for i,label in enumerate(labels):
            tag=name if label in ('roof','crop') else label
            if label=='crop' and name+'-detail' in shots:
                tag=name+'-detail'
            pair=pairs(ROOT/key,tag)
            if label=='crop' and tag==name:
                pair=detail(pair)
            else:
                pen.text((3,y+24+i*14),label[:3]+' '+str(shots[tag]['changed']),fill='#ccdcd4')
            for k,im in enumerate(pair):
                out.paste(im.resize((w,h),Image.Resampling.LANCZOS),(88+i*(w*2+6)+k*w,y))
    out.save(path,quality=96)


def sheets(keys,count=12,width=156):
    groups={'probe':[], 'block':[], 'roof':[], 'reverse':[]}
    for key in keys:
        cp=read(ROOT/key/'checkpoint.json')
        if cp.get('conflict'):
            groups['probe'].append((key,str(cp['conflict']['original']),cp['shots']))
        if cp['active']:
            groups['block'].append((key,'',cp['shots']))
            if 'reverse' in cp['shots']:
                groups['reverse'].append((key,'',cp['shots']))
            for item in cp['active']:
                groups['roof'].append((key,str(item['original']),cp['shots']))
    for group,labels in [('probe',['trialTop','trialAngle','section']),('block',['angle','far']),('roof',['roof','crop']),('reverse',['reverse'])]:
        items=groups[group]
        for i in range(0,len(items),count):
            path=ROOT/f'{group}-{keys[0]}-{i//count:02}.jpg'
            sheet(items[i:i+count],labels,path,width)
            print(path.name)


if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--rows',type=int,default=12)
    p.add_argument('--width',type=int,default=156)
    p.add_argument('--frames')
    p.add_argument('--bevel',action='store_true')
    args=p.parse_args()
    if args.bevel:
        ROOT=ROOT/'bevel'
    keys=args.frames.split(',') if args.frames else [p.parent.name for p in sorted(ROOT.glob('f[0-9]*/checkpoint.json'))]
    sheets(keys,args.rows,args.width)
