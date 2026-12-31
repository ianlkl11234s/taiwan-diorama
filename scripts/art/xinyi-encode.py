"""Inspect the rendered time sequence and add a local clock below the WebGL image."""
import hashlib, html, os
from base64 import b64encode
import json
from pathlib import Path
from subprocess import run, check_output
from PIL import Image
import numpy as np

root = Path(os.environ.get('OUT','work/release'))
meta = json.loads((root/'timelapse.json').read_text())
fps, frames = meta['fps'], meta['samples']
width, height = meta['width'], meta['height']
assert (width,height)==(896,504)
assert len(frames)==343

def tc(n):
    t = n*100//fps
    return f'0:00:{t//100:02d}.{t%100:02d}'

def clock(m):
    return f'{m//60:02d}:{m%60:02d}'

def title(layer, start, end, tags, text):
    events.append(f'Dialogue: {layer},{tc(start)},{tc(end)},Base,,0,0,0,,{{{tags}}}{text}')

def label(x,y,size,text,colour='F4F1EC',align=4,font='Noto Sans CJK TC',a=0,b=None):
    title(3,a,len(frames) if b is None else b,
          fr'\an{align}\pos({x},{y})\fn{font}\fs{size}\c&H{colour}&',text)

def bar(x,y,w,h,colour,layer=1,a=0,b=None):
    title(layer,a,len(frames) if b is None else b,
          fr'\an7\pos({x},{y})\p1\c&H{colour}&',f'm 0 0 l {w} 0 {w} {h} 0 {h}')

events = ['''[Script Info]
ScriptType: v4.00+
PlayResX: 1792
PlayResY: 1152
ScaledBorderAndShadow: yes
YCbCr Matrix: TV.709
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Base,Noto Sans CJK TC,32,&H00ffffff,&H00ffffff,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,4,0,0,0,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text''']
# ASS uses BGR colours.
gold='9AD8FF'
grey='CEC1AE'
label(42,1059,50,'臺北 · 信義',font='Noto Serif CJK TC')
label(42,1111,22,'S O M E W H E R E',grey,font='DejaVu Sans')
bar(294,1044,2,72,'504033')
x0,x1 = 623,1738
def x_at(minute):
    return round(x0+(x1-x0)*(minute-1020)/810)
bar(x0,1077,x1-x0,4,'635143')
for minute,txt in [(1061,'日落 17:41'),(1440,'午夜 00:00'),(1786,'日出 05:46')]:
    x=x_at(minute)
    bar(x-1,1067,3,24,'CAB99E')
    label(x,1113,31,txt,grey,5)
label(x0,1040,23,'10.01',grey,font='DejaVu Sans')
label(x1,1040,23,'10.02',grey,6,'DejaVu Sans')

diff = []
last = None
for i,s in enumerate(frames):
    minute = round(s['solar']['minute'], 6)
    t = minute+1440*s['day']
    assert s['n']==i and s['solar']['date']==meta['dates'][s['day']]
    assert t==(s['day']*1152+s['frame'])*1.25
    if i>0:
        assert t-prior==(1.25 if prior<1110 or prior>=1740 else 2.5 if prior<1470 else 5)
    prior=t
    path=root/'frames'/f'{i:04d}.jpg'
    assert hashlib.sha256(path.read_bytes()).hexdigest()==s['hash']
    with Image.open(path) as im:
        assert im.size==(width,height)
        gray=np.asarray(im.convert('L'),dtype=np.float32)
    assert gray.std()>7
    diff.append({'i':i,'time':t,'mean':float(gray.mean()),'delta':float(abs(last-gray).mean()) if i else 0})
    last=gray
    # Set the boundary just before the target frame (libass uses 10 ms steps).
    label(343,1077,74,clock(int(minute+.5)),gold,4,'DejaVu Sans Mono',i,i+1)
    x=x_at(t)
    bar(x0,1077,max(1,x-x0),4,gold,2,i,i+1)
    bar(x-4,1068,9,22,gold,2,i,i+1)
assert diff[0]['time']==1020 and prior==1830
assert len({s['hash'] for s in frames})==len(frames)
(root/'review.json').write_text(json.dumps(diff))
print('Largest changes', sorted(diff,key=lambda x:-x['delta'])[:6])
(root/'clock.ass').write_text('\n'.join(events)+'\n')
out=root/'Xinyi-1700-0630.mp4'
vf=f'scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p,pad=896:576:0:0:color=0x111C29,ass={root}/clock.ass'
run(['ffmpeg','-v','error','-y','-framerate',str(fps),'-i',str(root/'frames/%04d.jpg'),
     '-vf',vf,'-c:v','libx264','-crf','15','-preset','medium','-g',str(2*fps),'-pix_fmt','yuv420p',
     '-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-an','-movflags','+faststart',
     '-metadata','title=某處 SOMEWHERE · 臺北信義 17:00–06:30',
     '-metadata','comment=臺北市政府路燈清冊 via Mini Taiwan Pulse (OGDL 1.0), © OpenStreetMap contributors (ODbL), Overture Maps, 內政部 DTM, ESA WorldCover, Meta × WRI. See accompanying sources. Review only.',str(out)],check=True)
streams=json.loads(check_output(['ffprobe','-v','error','-show_streams','-of','json',str(out)]))['streams']
assert len(streams)==1 and streams[0]['codec_name']=='h264' and int(streams[0]['nb_frames'])==len(frames)
run(['ffmpeg','-v','error','-xerror','-i',str(out),'-f','null','-'],check=True)
print(out,streams[0]['duration'])

# Provide an offline single-file copy as well as the small relative-path page.

page = Path('scripts/art/xinyi-review.html').read_text()
# All comparisons use the exact camera and time of the movie. Keep the
# reference frames separate so publishing a new run cannot overwrite them.
baseline=Path(os.environ.get('BEFORE','work/plaza'))
if (baseline/'timelapse.json').exists() and baseline.resolve()!=root.resolve():
    previous=json.loads((baseline/'timelapse.json').read_text())
    for field in ('dates','view','width','height','fps'):
        assert previous[field]==meta[field]
    pairs={}
    for key,i in [('dusk',48),('evening',126),('closing',168),('midnight',204),('quiet',240),('morning',307)]:
        assert previous['samples'][i]['solar']==frames[i]['solar']
        for label,source in [('before',baseline),('after',root)]:
            path=source/'frames'/f'{i:04d}.jpg'
            dest=root/'stills'/f'{key}-{label}.jpg'
            dest.parent.mkdir(parents=True,exist_ok=True)
            dest.write_bytes(path.read_bytes())
            pairs[dest.relative_to(root).as_posix()]=dest
    (root/'index.html').write_text(page)
    def uri(path, mime):
        return 'data:'+mime+';base64,'+b64encode(path.read_bytes()).decode('ascii')
    pics = {key:uri(p,'image/jpeg') for key,p in pairs.items()}
    assert len(pics)==12
    page=page.replace('src="'+out.name+'"','src="'+uri(out,'video/mp4')+'"')
    page=page.replace('src="stills/', 'data-local="stills/').replace('<script>', '''<script>
const pictures='''+json.dumps(pics)+''';
for(const img of document.images) img.src=pictures[img.dataset.local];
''').replace("=prefix+'-before.jpg'", "=pictures[prefix+'-before.jpg']").replace("=prefix+'-after.jpg'", "=pictures[prefix+'-after.jpg']")
    page=page.replace('其餘授權及來源詳附檔 SOURCE.md。','<details><summary>資料來源與授權</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere">'+
        html.escape(Path('data/SOURCE.md').read_text())+'</pre></details>')
    (root/'Xinyi-review.html').write_text(page)
