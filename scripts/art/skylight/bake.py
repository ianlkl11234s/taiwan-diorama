"""Bake optical properties and keyed views for the standalone WebGL player."""
import subprocess,json,sys,os
from pathlib import Path
from PIL import Image
import numpy as np
cache=Path('work/skylight')
out=Path('art/sky')
out.mkdir(exist_ok=True,parents=True)
cache.mkdir(exist_ok=True,parents=True)
baker=cache/'cloud'
subprocess.run(['g++','-O3','-std=c++17','-ffast-math','-fopenmp',str(Path(__file__).with_name('cloud.cpp')),'-o',baker],check=True)
scenes=['fire','veil','storm','tide','blue']
keys=[(421,64),(1058,394),(235,694),(643,662),(711,57)]
manifest=[]
for mode,id in enumerate(scenes):
    folder=cache/id
    if not (folder/'view.json').exists():
        if not os.getenv('DRAFT'):raise FileNotFoundError(f"Capture {id} before publishing")
        continue
    spec=json.loads((folder/'view.json').read_text())
    manifest.append(spec)
    if len(sys.argv)>1 and id not in sys.argv[1:]:continue
    mask=Image.open(folder/'mask.png').convert('L').point(lambda v: min(255, v*4))
    for e in (0,1,2):
        plate=folder/f'{e}.png'
        if os.getenv('DRAFT') and not plate.exists():plate=folder/'1.png'
        img=Image.open(plate).convert('RGB')
        if not os.getenv('DRAFT') and img.size!=(1440,810):
            raise ValueError(f"Wrong plate size {plate}")
        img.putalpha(mask)
        img.save(out/f'{id}-{e}.webp',quality=95,method=5)
    if os.getenv('VIEWS_ONLY'):continue
    mid=spec['sun'][1]
    for layer,seed in enumerate(keys[mode]):
        if layer and mode==4:continue
        w,h=(1728,810) if not layer else (1152,540)
        args=[mode,layer,seed,w,h,spec['fov'],spec['pitch'],mid['azimuth']-spec['az'],mid['altitude']]
        buf=subprocess.check_output([baker,*map(str,args)],env=dict(os.environ,OMP_NUM_THREADS='3'))
        img=Image.frombytes('RGBA',(w,h),buf)
        print(id,layer,np.round(np.array(img).mean(axis=(0,1)),1),flush=True)
        img.save(out/f'{id}-layer{layer}.webp',quality=96,method=5)
(out/'scenes.json').write_text(json.dumps(manifest,indent=2)+'\n')
