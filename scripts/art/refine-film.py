"""Optional patch pass for the initial screening. Production re-renders only need 'film'.

Use the second WebGL draw for both horizon passages and the HDR change. Check that control
frames outside the change agree, and retain original JPEGs for inspection.
"""
from pathlib import Path
from PIL import Image,ImageChops,ImageStat
from subprocess import run
import json,os

root=Path('work/art-direction')
reports=root/'reports'
day=json.loads((reports/'film-harbor.json').read_text())
patches=[json.loads((reports/f'{stage}-harbor.json').read_text()) for stage in ['horizon','daylight']]
for key in ['date','minute','view','width','center','times','step','seed','buildings','roads']:
    assert all(day[key]==patch[key] for patch in patches),key
assert day['step']==1 and len(day['samples'])==1152
def source(r):
    prefix=r['stage']+'-' if r['stage']!='film' else ''
    return root/'frames'/(prefix+'harbor-'+r['revision'][:8]+f"-{r['width']}-{r['step']}")

folder=root/'frames'/'screened-hdr'
folder.mkdir(exist_ok=True)
repl={p['n']:(patch,p) for patch in patches for p in patch['samples']}
row={}
for i in range(1152):
    name=f'{i:04d}.jpg'
    src=source(day)/name
    if i in repl:
        patch,sample=repl[i]
        dst=source(patch)/name
        assert sample['lights']==day['samples'][i]['lights']
        a,b=Image.open(src).convert('L'),Image.open(dst).convert('L')
        diff=ImageStat.Stat(ImageChops.difference(a,b)).mean[0]
        row[i]=dict(old=ImageStat.Stat(a).mean[0],new=ImageStat.Stat(b).mean[0],delta=diff)
        if i-1 not in repl or i+1 not in repl:
            assert diff<.2, (i,diff)
        src=dst
    os.link(src,folder/(name+'.part'))
    os.replace(folder/(name+'.part'),folder/name)
(reports/'refinement.json').write_text(json.dumps(row,indent=2))
run(['ffmpeg','-loglevel','error','-y','-framerate','24','-i',folder/'%04d.jpg','-vf','format=yuv420p',
     '-c:v','libx264','-crf','16','-movflags','+faststart',root/'videos/harbor.mp4'],check=True)
print('Re-drew',len(row),'frames, including controls at the edges')
