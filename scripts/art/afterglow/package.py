"""Read back the three rendered films, export matching stills, and bundle an offline comparison."""
from pathlib import Path
import json, os, subprocess, zipfile
root=Path(os.getenv('OUT','work/after'))
site=root/'public'
code=Path(__file__).parent
for name in ['city','light','pair']:
    movie=site/f'{name}.mp4'
    info=json.loads(subprocess.check_output(['ffprobe','-v','error','-of','json','-show_streams',movie]))
    stream=info['streams'][0]
    assert stream['codec_name']=='h264' and int(stream['nb_frames'])==1441
    assert stream['avg_frame_rate']=='30/1'
    print(movie,stream['duration'],stream['width'],stream['height'],flush=True)
    subprocess.run(['ffmpeg','-nostdin','-y','-xerror','-v','error','-i',movie,'-vf','select=eq(n\\,960)','-fps_mode','vfr','-q:v','2',site/f'{name}.jpg'],check=True)
player=(code/'player.html').read_text()
player=player[:player.index('<h2 id="archive">')]+player[player.index('<footer>'):]
player=player[:player.index('const works=')]+'</script></html>'
player=player.replace('<div><a href="#archive">前作放映室 ↓</a></div>','')
player=player.replace('<a href="Tainan.zip" download>三支影片與劇照 ZIP ↓</a>','').replace('?save','')
out=site/'Tainan.zip'
temp=root/'Tainan.tmp'
with zipfile.ZipFile(temp,'w',compression=zipfile.ZIP_STORED) as z:
    z.writestr('index.html',player)
    for name in ['city','light','pair']:
        for ext in ['jpg','mp4']:
            z.write(site/f'{name}.{ext}',f'{name}.{ext}')
with zipfile.ZipFile(temp) as z:
    assert not z.testzip()
temp.replace(out)
print('ZIP verified',out.stat().st_size)
