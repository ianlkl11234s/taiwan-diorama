"""Project a day of synthetic walks into a small anonymous screen-space score."""
import argparse
import json
from math import cos, sin
from pathlib import Path
from struct import Struct
from PIL import Image

parser = argparse.ArgumentParser()
parser.add_argument('root', type=Path, nargs='?', default='work/after')
parser.add_argument('out', type=Path, nargs='?', default='work/echo')
args = parser.parse_args()
src, dest = args.root, args.out
dest.mkdir(exist_ok=True, parents=True)
camera = json.loads((src / 'camera.json').read_text())
times = [240,300,320,340,360,380,420,480,540,600,720,840,900,960,
         1020,1040,1060,1080,1100,1120,1160,1260,1380,1560]
assert set(times).issubset(camera['frames'])
# Never ship the underlying street graph. Each fixed-size record is drawn
# independently. Positions are in 1/16 px, times in 1/40 min.
record = Struct('<7H2B')
lines, stops = bytearray(), bytearray()
def point(x):return round((x+256)*16)
def visible(a,b):
    x,y,_ = a
    u,v,_ = b
    return max(x,u)>-32 and min(x,u)<1312 and max(y,v)>-32 and min(y,v)<832

def simplified(pts):
    # Use distance travelled as parameter to preserve projected speed.
    a, b = pts[0], pts[-1]
    if len(pts)>2:
        worst, split = .38**2, None
        for i,(x,y,d) in enumerate(pts[1:-1],1):
            w=(d-a[2])/max(.001,b[2]-a[2])
            err=(x-a[0]-(b[0]-a[0])*w)**2+(y-a[1]-(b[1]-a[1])*w)**2
            if err>worst:worst,split=err,i
        if split:
            yield from simplified(pts[:split+1])
            yield from simplified(pts[split:])
            return
    if visible(a,b):yield a,b

shown=0
with (src/'walks.txt').open() as f:
    total=int(f.readline())
    for n in range(1,total+1):
        start,speed,hold,tone,power,count=map(float,f.readline().split())
        pts=[tuple(map(float,f.readline().split())) for _ in range(int(count))]
        if n%6==0:tone=int(n%5==0)
        elif n%11==0:tone=3
        tail=round(hold*40),int(tone),round(power*160)
        any_line=False
        for (x,y,d),(u,v,e) in simplified(pts):
            t=(start+d/speed)%1440
            lines.extend(record.pack(point(x),point(y),point(u),point(v),
                                      round(t*40),max(1,round((e-d)*40/speed)),*tail))
            any_line=True
        shown+=any_line
        a=pts[-1]
        if visible(a,a):
            x,y,d=a
            angle=n*2.39996
            rr=2+(n%17)*.65
            stops.extend(record.pack(point(x),point(y),point(x+rr*cos(angle)),point(y+rr*sin(angle)),
                                     round(((start+d/speed)%1440)*40),n%65536,*tail))
assert len(lines)>0
(dest/'paths.bin').write_bytes(lines+stops)
info=dict(frames=times,walks=total,visible=shown,lines=len(lines)//16,stops=len(stops)//16,
          date=camera['date'],lon=camera['lon'],lat=camera['lat'])
(dest/'day.json').write_text(json.dumps(info,indent=2)+'\n')
print(info,flush=True)
# Colour plates are already rendered in perspective by the original viewer.
sheet=Image.new('RGB',(4*960,6*600))
for i,t in enumerate(times):
    with Image.open(src/f'sky/{t}.jpg') as plate:
        assert plate.size==(1280,800)
        sheet.paste(plate.resize((960,600),Image.Resampling.LANCZOS),(i%4*960,i//4*600))
sheet.save(dest/'day.webp',quality=88,method=5)
