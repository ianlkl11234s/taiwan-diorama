"""Combine the two time-coded renders on the same time axis for inspection."""
import json
import os
from pathlib import Path
from subprocess import run, check_output

root=Path(os.environ.get('OUT','work/release'))
baseline=Path(os.environ.get('BEFORE','work/plaza'))
a,b=[json.loads((p/'timelapse.json').read_text()) for p in (baseline,root)]
assert all(a[k]==b[k] for k in ('view','width','height','dates','fps'))
assert [r['solar'] for r in a['samples']]==[r['solar'] for r in b['samples']]
name='Xinyi-1700-0630.mp4'
out=root/'Xinyi-comparison.mp4'
filters=(
    '[0:v][1:v]hstack=inputs=2:shortest=1,pad=iw:ih+48:0:48:color=0x111C29,'
    "drawtext=font='Noto Sans CJK TC':text='上次縮時':fontcolor=0xCFDBEB:fontsize=23:x=24:y=11,"
    "drawtext=font='Noto Sans CJK TC':text='正式版':fontcolor=0xFFD89A:fontsize=23:x=920:y=11,"
    "drawbox=x=895:y=0:w=2:h=ih:color=0x111C29:t=fill"
)
run(['ffmpeg','-v','error','-y','-i',str(baseline/name),'-i',str(root/name),
     '-filter_complex',filters,'-c:v','libx264','-crf','16','-preset','fast','-pix_fmt','yuv420p',
     '-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-an','-movflags','+faststart',
     '-metadata','title=某處 SOMEWHERE · 信義夜景兩版同步比較',str(out)],check=True)
streams=json.loads(check_output(['ffprobe','-v','error','-show_streams','-of','json',str(out)]))['streams']
assert int(streams[0]['nb_frames'])==len(b['samples'])
run(['ffmpeg','-v','error','-xerror','-i',str(out),'-f','null','-'],check=True)
print(out,streams[0]['duration'])
