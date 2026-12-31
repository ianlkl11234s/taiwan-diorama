"""Cut the reel without audio. Check the *encoded* movies and the WebGL seam."""
from pathlib import Path
import json
from subprocess import run, check_output
from PIL import Image, ImageDraw, ImageChops, ImageStat

root = Path('work/art-direction')
reports = root/'reports'
videos = root/'videos'
ids = ['lanyu','chishang','xinyi','tainan','harbor','jiufen']
frames = {site:1152 if site=='harbor' else 192 for site in ids}
reel = videos/'somewhere.mp4'
inputs = []
for site in ids:
    if site=='harbor':
        inputs.extend(['-ss','29'])
    inputs.extend(['-t','8','-i',str(videos/f'{site}.mp4')])
run(['ffmpeg','-v','error','-y',*inputs,'-filter_complex',
     ''.join(f'[{i}:v:0]' for i in range(6))+'concat=n=6:v=1:a=0[v]',
     '-map','[v]','-c:v','libx264','-crf','16','-pix_fmt','yuv420p',
     '-movflags','+faststart',str(reel)],check=True)
result={}
for site,total in [*frames.items(),('somewhere',1152)]:
    video = videos/f'{site}.mp4'
    streams=json.loads(check_output(['ffprobe','-loglevel','error','-show_streams','-of','json',video]))['streams']
    assert len(streams)==1 and streams[0]['codec_type']=='video'
    stream=streams[0]
    assert stream['avg_frame_rate']=='24/1' and int(stream['nb_frames'])==total
    assert abs(float(stream['duration'])-total/24)<.001
    # Decode every frame, monitoring the brightest transitions and the wrap.
    buf=check_output(['ffmpeg','-v','error','-i',video,'-vf','scale=160:90','-f','rawvideo','-pix_fmt','gray','-'])
    assert len(buf)==total*14400
    luma=[sum(buf[i:i+14400])/14400 for i in range(0,len(buf),14400)]
    delta=[abs(b-a) for a,b in zip(luma,luma[1:])]
    result[site]={'frames':total,'range':[min(luma),max(luma)],'maxDelta':max(delta),
                  'at':1+delta.index(max(delta)),'wrapDelta':abs(luma[0]-luma[-1])}
    if site!='somewhere':
        report=json.loads((reports/f'film-{site}.json').read_text())
        assert not report['errors']
        result[site]['stride']=report['step']
        result[site]['events']=sorted(set(a for s in report['samples'] for a in (s.get('life') or [])))
    print(site,result[site])
    if site in ['harbor','somewhere']:
        run(['ffmpeg','-v','error','-y','-i',video,'-vf',
            'select=not(mod(n\\,48)),scale=250:-1,tile=4x6:padding=2:color=white',
            '-frames:v','1','-q:v','2',root/'comparisons'/f'film-{site}.jpg'],check=True)

def diff(p,q):
    return ImageStat.Stat(ImageChops.difference(Image.open(p),Image.open(q))).mean

report=json.loads((reports/'film-harbor.json').read_text())
source=root/'frames'/('harbor-'+report['revision'][:8]+f"-{report['width']}-{report['step']}")
loop=lambda n: videos/f'loop-{n}.jpg'
seam={str(n):diff(loop(0),loop(n)) for n in [1151,1152,2303,2304]}
seam['source0']=diff(loop(0),source/'0000.jpg')
print('Mean absolute channel errors vs 0',seam)
result['seam']=seam
(reports/'screening.json').write_text(json.dumps(result,indent=2))
